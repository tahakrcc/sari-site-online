'use node';

import { Environment, SignedDataVerifier } from '@apple/app-store-server-library';
import { importPKCS8, SignJWT } from 'jose';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { action, env, internalAction } from './_generated/server';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { storeProductById } from '../shared/storeProducts';
import { APPLE_ROOT_CERTIFICATES_BASE64 } from './lib/appleRootCertificates';

const APP_BUNDLE_ID = 'com.sariaraba.app';
const platformValidator = v.union(v.literal('ios'), v.literal('android'));
const TRANSIENT = new Set([408, 425, 429, 500, 502, 503, 504]);
// Apple App Store Server API resmî host adları (`.itunes` içerir). TestFlight işlemleri
// sandbox'ta oluştuğu için sandbox önce denenir; 401 gelirse sıradaki ortama geçilir.
export const APPLE_VERIFICATION_TARGETS = [
  { url: 'https://api.storekit-sandbox.itunes.apple.com', environment: Environment.SANDBOX },
  { url: 'https://api.storekit.itunes.apple.com', environment: Environment.PRODUCTION },
] as const;
const reconcileGoogleVoidsRef = makeFunctionReference<'action', { pageToken?: string }, { processed: number; hasMore: boolean }>('storeVerification:reconcileGoogleVoidedPurchases');
const isPurchaseRecordedRef = makeFunctionReference<
  'query',
  { externalTransactionId: string; platform: 'ios' | 'android'; productId: string },
  boolean
>('store:isPurchaseRecorded');
type JsonRecord = Record<string, unknown>;
type VerifiedPurchase = { productId: string; externalTransactionId: string; environment?: string };

class AppleSandboxAccountMismatchError extends Error {
  constructor() {
    super('Apple TestFlight işlemi başka bir oyuncu hesabına ait.');
    this.name = 'AppleSandboxAccountMismatchError';
  }
}

function record(value: unknown): JsonRecord | null { return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as JsonRecord : null; }
function textField(value: JsonRecord | null, key: string): string | null { return typeof value?.[key] === 'string' ? value[key] as string : null; }
async function json(response: Response): Promise<unknown> { const value = await response.text(); try { return value ? JSON.parse(value) as unknown : null; } catch { return null; } }
async function sha256(value: string): Promise<string> { return Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))).toString('hex'); }

export async function fetchWithPolicy(url: string, init: RequestInit, maxAttempts = 3): Promise<Response> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      if (!TRANSIENT.has(response.status) || attempt === maxAttempts) return response;
    } catch {
      if (attempt === maxAttempts) throw new Error('Mağaza sağlayıcısına ulaşılamadı.');
    } finally { clearTimeout(timer); }
    await new Promise((resolve) => setTimeout(resolve, attempt * 150));
  }
  throw new Error('Mağaza sağlayıcısına ulaşılamadı.');
}

function configuredAppleAppId(): number {
  const appId = Number((env as typeof env & { APPLE_APP_ID?: string }).APPLE_APP_ID);
  if (!Number.isSafeInteger(appId) || appId <= 0) throw new Error('Apple uygulama kimliği yapılandırılmamış.');
  return appId;
}
export function createAppleVerifier(environment: Environment): SignedDataVerifier {
  const roots = APPLE_ROOT_CERTIFICATES_BASE64.map((certificate) => Buffer.from(certificate, 'base64'));
  return new SignedDataVerifier(roots, true, environment, APP_BUNDLE_ID, environment === Environment.PRODUCTION ? configuredAppleAppId() : undefined);
}
export function assertAppleTransactionFields(payload: {
  transactionId?: string;
  productId?: string;
  bundleId?: string;
  environment?: string;
  appAccountToken?: string;
  revocationDate?: number;
}, expected: { transactionId: string; productId: string; accountToken: string; environment: Environment }) {
  if (payload.transactionId !== expected.transactionId || payload.productId !== expected.productId || payload.bundleId !== APP_BUNDLE_ID || payload.environment !== expected.environment) throw new Error('Apple işlem alanları eşleşmiyor.');
  if (payload.revocationDate !== undefined) throw new Error('Apple işlemi iade edilmiş.');
  if (payload.appAccountToken !== expected.accountToken) {
    if (expected.environment === Environment.SANDBOX) throw new AppleSandboxAccountMismatchError();
    throw new Error('Apple işlemi bu oyuncu hesabına ait değil.');
  }
}
async function appleAuthorizationToken(): Promise<string> {
  const { APPLE_IAP_ISSUER_ID: issuer, APPLE_IAP_KEY_ID: keyId, APPLE_IAP_PRIVATE_KEY: rawKey } = env;
  if (!issuer || !keyId || !rawKey) throw new Error('Apple IAP sunucu anahtarları yapılandırılmamış.');
  const key = await importPKCS8(rawKey.replace(/\\n/g, '\n'), 'ES256');
  return await new SignJWT({ bid: APP_BUNDLE_ID }).setProtectedHeader({ alg: 'ES256', kid: keyId, typ: 'JWT' }).setIssuer(issuer).setAudience('appstoreconnect-v1').setIssuedAt().setExpirationTime('5m').sign(key);
}
async function verifyApple(transactionId: string, productId: string, accountToken: string): Promise<VerifiedPurchase> {
  if (!/^\d{6,30}$/.test(transactionId)) throw new Error('Apple işlem kimliği geçersiz.');
  const authorization = await appleAuthorizationToken();
  // TestFlight işlemleri sandbox ortamında oluşur. Sandbox'ı önce denemek,
  // uygulama henüz canlı mağazada değilken production uç noktasının verdiği
  // 401 yanıtının geçerli bir TestFlight işlemini engellemesini önler.
  let authorizationRejected = false;
  for (const target of APPLE_VERIFICATION_TARGETS) {
    const response = await fetchWithPolicy(`${target.url}/inApps/v1/transactions/${encodeURIComponent(transactionId)}`, { headers: { Authorization: `Bearer ${authorization}` } });
    if (response.status === 404) continue;
    if (response.status === 401) {
      authorizationRejected = true;
      continue;
    }
    if (!response.ok) throw new Error('Apple satın alma doğrulanamadı.');
    const signed = textField(record(await json(response)), 'signedTransactionInfo');
    if (!signed || signed.length > 32_768) throw new Error('Apple işlem yanıtı geçersiz.');
    let payload: Awaited<ReturnType<SignedDataVerifier['verifyAndDecodeTransaction']>>;
    try { payload = await createAppleVerifier(target.environment).verifyAndDecodeTransaction(signed); }
    catch { throw new Error('Apple imza doğrulaması başarısız.'); }
    assertAppleTransactionFields(payload, { transactionId, productId, accountToken, environment: target.environment });
    return { productId, externalTransactionId: `apple:${transactionId}`, environment: target.environment };
  }
  if (authorizationRejected) throw new Error('Apple satın alma sunucusu yetkilendirmeyi reddetti.');
  throw new Error('Apple işlemi bulunamadı.');
}

async function googleAccessToken(): Promise<string> {
  const raw = env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON;
  if (!raw) throw new Error('Google Play servis hesabı yapılandırılmamış.');
  let value: unknown; try { value = JSON.parse(raw); } catch { throw new Error('Google Play servis hesabı JSON biçimi geçersiz.'); }
  const credentials = record(value);
  const email = textField(credentials, 'client_email');
  const rawKey = textField(credentials, 'private_key');
  const tokenUri = textField(credentials, 'token_uri') ?? 'https://oauth2.googleapis.com/token';
  if (!email || !rawKey || !tokenUri.startsWith('https://')) throw new Error('Google Play servis hesabı alanları eksik.');
  const key = await importPKCS8(rawKey.replace(/\\n/g, '\n'), 'RS256');
  const assertion = await new SignJWT({ scope: 'https://www.googleapis.com/auth/androidpublisher' }).setProtectedHeader({ alg: 'RS256', typ: 'JWT' }).setIssuer(email).setSubject(email).setAudience(tokenUri).setIssuedAt().setExpirationTime('10m').sign(key);
  const response = await fetchWithPolicy(tokenUri, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
  const token = textField(record(await json(response)), 'access_token');
  if (!response.ok || !token) throw new Error('Google Play yetkilendirmesi başarısız.');
  return token;
}
export function assertGooglePurchaseFields(body: JsonRecord, productId: string, accountToken: string) {
  if (textField(record(body.purchaseStateContext), 'purchaseState') !== 'PURCHASED') throw new Error('Google Play işlemi henüz tamamlanmamış.');
  const lines = Array.isArray(body.productLineItem) ? body.productLineItem : [];
  if (lines.length !== 1 || textField(record(lines[0]), 'productId') !== productId) throw new Error('Google Play ürün kimliği eşleşmiyor.');
  const identifiers = record(body.obfuscatedExternalAccountIdentifiers);
  if ((textField(identifiers, 'obfuscatedExternalAccountId') ?? textField(body, 'obfuscatedExternalAccountId')) !== accountToken) throw new Error('Google Play işlemi bu oyuncu hesabına ait değil.');
}
async function verifyGoogle(purchaseToken: string, productId: string, accountToken: string, accessToken: string): Promise<VerifiedPurchase> {
  if (purchaseToken.length < 16 || purchaseToken.length > 8_192) throw new Error('Google Play satın alma anahtarı geçersiz.');
  const response = await fetchWithPolicy(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP_BUNDLE_ID}/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const body = record(await json(response));
  if (!response.ok || !body) throw new Error('Google Play satın alma doğrulanamadı.');
  assertGooglePurchaseFields(body, productId, accountToken);
  return { productId, externalTransactionId: `google:${await sha256(purchaseToken)}`, environment: record(body.testPurchaseContext) ? 'test' : 'production' };
}
export async function consumeGoogle(productId: string, purchaseToken: string, accessToken: string): Promise<boolean> {
  const response = await fetchWithPolicy(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP_BUNDLE_ID}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(purchaseToken)}:consume`, { method: 'POST', headers: { Authorization: `Bearer ${accessToken}` } });
  if (response.ok) return true;
  const check = await fetchWithPolicy(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP_BUNDLE_ID}/purchases/productsv2/tokens/${encodeURIComponent(purchaseToken)}`, { headers: { Authorization: `Bearer ${accessToken}` } });
  const body = record(await json(check));
  const lines = Array.isArray(body?.productLineItem) ? body.productLineItem : [];
  if (check.ok && lines.length === 1 && textField(record(lines[0]), 'productId') === productId
    && textField(record(record(lines[0])?.productOfferDetails), 'consumptionState') === 'CONSUMPTION_STATE_CONSUMED') return true;
  if ([400, 404, 410].includes(response.status) && [400, 404, 410].includes(check.status)) throw new GoogleFinalizationRejected();
  return false;
}

export const verifyAndGrantPurchase = action({
  args: { platform: platformValidator, productId: v.string(), transactionId: v.optional(v.string()), purchaseToken: v.string() },
  returns: v.union(
    v.object({ outcome: v.literal('granted'), duplicate: v.boolean(), balance: v.number(), coins: v.number(), bonusPromotionCount: v.number(), serverFinalized: v.boolean() }),
    v.object({ outcome: v.literal('refunded') }),
    v.object({ outcome: v.literal('stale_sandbox_transaction') }),
    v.object({ outcome: v.literal('account_mismatch_pending') }),
  ),
  handler: async (ctx, args) => {
    if (!storeProductById(args.productId)) throw new Error('Bilinmeyen mağaza ürünü.');
    const actor: { playerId: Id<'players'>; accountToken: string } = await ctx.runMutation(internal.store.ensurePurchaseActor, {});
    const tokenFingerprint = await sha256(args.purchaseToken);
    let verified: VerifiedPurchase;
    let accessToken: string | undefined;
    if (args.platform === 'ios') {
      try {
        verified = await verifyApple(args.transactionId ?? '', args.productId, actor.accountToken);
      } catch (error) {
        // TestFlight can replay unfinished consumables created before the player
        // switched or recreated their in-game account. The signed transaction is
        // valid, but it must not grant credit to the new account. Return a
        // structured result so the client can finish only this sandbox item and
        // unblock future purchases of the same product.
        if (error instanceof AppleSandboxAccountMismatchError) {
          const externalTransactionId = `apple:${args.transactionId ?? ''}`;
          const alreadyRecorded: boolean = await ctx.runQuery(isPurchaseRecordedRef, {
            externalTransactionId,
            platform: 'ios',
            productId: args.productId,
          });
          return alreadyRecorded
            ? { outcome: 'stale_sandbox_transaction' as const }
            : { outcome: 'account_mismatch_pending' as const };
        }
        throw error;
      }
    }
    else { accessToken = await googleAccessToken(); verified = await verifyGoogle(args.purchaseToken, args.productId, actor.accountToken, accessToken); }
    const granted: { duplicate: boolean; refunded: boolean; balance: number; coins: number; bonusPromotionCount: number } = await ctx.runMutation(internal.store.grantVerifiedPurchase, { playerId: actor.playerId, platform: args.platform, productId: verified.productId, externalTransactionId: verified.externalTransactionId, tokenFingerprint, environment: verified.environment, serverFinalizationRequired: args.platform === 'android', googlePurchaseToken: args.platform === 'android' ? args.purchaseToken : undefined });
    if (granted.refunded) return { outcome: 'refunded' as const };
    const { refunded: _refunded, ...credit } = granted;
    if (args.platform === 'ios') return { outcome: 'granted' as const, ...credit, serverFinalized: true };
    let serverFinalized = false;
    try { serverFinalized = await consumeGoogle(args.productId, args.purchaseToken, accessToken!); } catch { /* persisted below */ }
    await ctx.runMutation(internal.store.markServerFinalization, { externalTransactionId: verified.externalTransactionId, completed: serverFinalized, errorCode: serverFinalized ? undefined : 'consume_failed' });
    return { outcome: 'granted' as const, ...credit, serverFinalized };
  },
});

export const reconcileGoogleVoidedPurchases = internalAction({
  args: { pageToken: v.optional(v.string()) },
  returns: v.object({ processed: v.number(), hasMore: v.boolean() }),
  handler: async (ctx, args) => {
    if (args.pageToken && args.pageToken.length > 1_000) throw new Error('Geçersiz reconciliation cursor.');
    // Yerel geliştirmede mağaza servis hesabı bulunmaz. Production yayın kapısı
    // bu anahtarı ayrıca zorunlu tuttuğu için dev cron'unu hata gürültüsüne
    // çevirmeden güvenle atlayabiliriz.
    if (!env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON) return { processed: 0, hasMore: false };
    const accessToken = await googleAccessToken();
    const url = new URL(`https://androidpublisher.googleapis.com/androidpublisher/v3/applications/${APP_BUNDLE_ID}/purchases/voidedpurchases`);
    url.searchParams.set('maxResults', '100');
    if (args.pageToken) url.searchParams.set('token', args.pageToken);
    const response = await fetchWithPolicy(url.toString(), { headers: { Authorization: `Bearer ${accessToken}` } });
    const body = record(await json(response));
    if (!response.ok || !body) throw new Error('Google Play reconciliation tamamlanamadı.');
    const purchases = Array.isArray(body.voidedPurchases) ? body.voidedPurchases.slice(0, 100) : [];
    let processed = 0;
    for (const rawPurchase of purchases) {
      const purchase = record(rawPurchase);
      const purchaseToken = textField(purchase, 'purchaseToken');
      if (!purchaseToken || purchaseToken.length > 8_192) continue;
      const fingerprint = await sha256(purchaseToken);
      const eventSuffix = textField(purchase, 'orderId') ?? fingerprint;
      const voidedTime = textField(purchase, 'voidedTimeMillis') ?? 'unknown';
      await ctx.runMutation(internal.store.processServerRefund, { provider: 'google', eventId: `voided:${eventSuffix}:${voidedTime}`, eventType: 'voided_purchase', externalTransactionId: `google:${fingerprint}` });
      processed += 1;
    }
    const nextPageToken = textField(record(body.tokenPagination), 'nextPageToken');
    if (nextPageToken && nextPageToken.length <= 1_000) await ctx.scheduler.runAfter(0, reconcileGoogleVoidsRef, { pageToken: nextPageToken });
    return { processed, hasMore: Boolean(nextPageToken) };
  },
});

class GoogleFinalizationRejected extends Error {}

export const retryGoogleFinalization = internalAction({
  args: { externalTransactionId: v.string() }, returns: v.null(),
  handler: async (ctx, args) => {
    const claim = await ctx.runMutation(internal.store.claimFinalization, args);
    if (!claim) return null;
    let completed = false;
    let permanent = false;
    try { completed = await consumeGoogle(claim.productId, claim.purchaseToken, await googleAccessToken()); }
    catch (error) { permanent = error instanceof GoogleFinalizationRejected; }
    await ctx.runMutation(internal.store.finishFinalizationAttempt, { ...args, attempt: claim.attempt, completed, permanent });
    return null;
  },
});
