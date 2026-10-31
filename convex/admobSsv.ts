import { env, httpAction } from './_generated/server';
import { internal } from './_generated/api';

const GOOGLE_KEYS_URL = 'https://www.gstatic.com/admob/reward/verifier-keys.json';
let keyCache: { expiresAt: number; keys: Array<{ keyId: number; pem: string }> } | undefined;

async function verifierKey(keyId: number) {
  if (!keyCache || keyCache.expiresAt <= Date.now()) {
    let response: Response | undefined;
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8_000);
      try {
        response = await fetch(GOOGLE_KEYS_URL, { signal: controller.signal });
        if (response.ok || (response.status < 500 && response.status !== 429)) break;
      } catch { if (attempt === 3) throw new Error('AdMob doğrulama anahtarları alınamadı.'); }
      finally { clearTimeout(timer); }
    }
    if (!response) throw new Error('AdMob doğrulama anahtarları alınamadı.');
    if (!response.ok) throw new Error('AdMob doğrulama anahtarları alınamadı.');
    const body = await response.json() as { keys?: Array<{ keyId?: number; pem?: string }> };
    const keys = (body.keys ?? []).filter((key): key is { keyId: number; pem: string } => Number.isInteger(key.keyId) && typeof key.pem === 'string');
    keyCache = { keys, expiresAt: Date.now() + 23 * 60 * 60 * 1000 };
  }
  return keyCache.keys.find((key) => key.keyId === keyId)?.pem;
}

function failure(message: string, status = 400) {
  return new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
}

function base64Bytes(value: string) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  return Uint8Array.from(atob(normalized), (character) => character.charCodeAt(0));
}

function pemBytes(pem: string) {
  return base64Bytes(pem.replace(/-----BEGIN PUBLIC KEY-----|-----END PUBLIC KEY-----|\s/g, ''));
}

// AdMob ECDSA imzası DER biçimindedir; WebCrypto ise 32 baytlık r + 32 baytlık s bekler.
function derEcdsaToRaw(der: Uint8Array) {
  if (der[0] !== 0x30) throw new Error('Geçersiz DER imzası.');
  let offset = 2;
  if (der[1] & 0x80) offset = 2 + (der[1] & 0x7f);
  if (der[offset++] !== 0x02) throw new Error('Geçersiz DER r alanı.');
  const rLength = der[offset++];
  const r = der.slice(offset, offset + rLength); offset += rLength;
  if (der[offset++] !== 0x02) throw new Error('Geçersiz DER s alanı.');
  const sLength = der[offset++];
  const s = der.slice(offset, offset + sLength);
  const raw = new Uint8Array(64);
  raw.set(r.slice(Math.max(0, r.length - 32)), 32 - Math.min(32, r.length));
  raw.set(s.slice(Math.max(0, s.length - 32)), 64 - Math.min(32, s.length));
  return raw;
}

async function validSignature(pem: string, content: string, encodedSignature: string) {
  const key = await crypto.subtle.importKey('spki', pemBytes(pem), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  const signature = derEcdsaToRaw(base64Bytes(decodeURIComponent(encodedSignature)));
  return await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, signature, new TextEncoder().encode(content));
}

type SsvConfig = { adUnitIds: string[]; rewardItem: string; rewardAmount: string };
export function validateSsvFields(params: URLSearchParams, config: SsvConfig) {
  const one = (name: string, max: number) => {
    const values = params.getAll(name);
    return values.length === 1 && values[0].length > 0 && values[0].length <= max ? values[0] : null;
  };
  const nonce = one('custom_data', 128);
  const accountToken = one('user_id', 128);
  const transactionId = one('transaction_id', 160);
  const timestampText = one('timestamp', 16);
  const adUnit = one('ad_unit', 160);
  const rewardItem = one('reward_item', 80);
  const rewardAmount = one('reward_amount', 20);
  const timestamp = Number(timestampText);
  if (!nonce || !accountToken || !transactionId || !Number.isSafeInteger(timestamp)) throw new Error('invalid_fields');
  if (!adUnit || !config.adUnitIds.includes(adUnit) || rewardItem !== config.rewardItem || rewardAmount !== config.rewardAmount) throw new Error('reward_mismatch');
  return { nonce, accountToken, transactionId, timestamp };
}

export const admobReward = httpAction(async (ctx, request) => {
  try {
    const rawQuery = request.url.split('?')[1] ?? '';
    if (!rawQuery || rawQuery.length > 8_192) return failure('Geçersiz AdMob callback biçimi.');
    const signatureMarker = '&signature=';
    const keyMarker = '&key_id=';
    const signatureIndex = rawQuery.lastIndexOf(signatureMarker);
    const keyIndex = rawQuery.lastIndexOf(keyMarker);
    if (signatureIndex <= 0 || keyIndex <= signatureIndex || rawQuery.indexOf('&', keyIndex + keyMarker.length) !== -1) return failure('Geçersiz AdMob callback biçimi.');
    const signedContent = rawQuery.slice(0, signatureIndex);
    const encodedSignature = rawQuery.slice(signatureIndex + signatureMarker.length, keyIndex);
    const keyId = Number(rawQuery.slice(keyIndex + keyMarker.length));
    if (!Number.isSafeInteger(keyId)) return failure('Geçersiz anahtar kimliği.');
    const pem = await verifierKey(keyId);
    if (!pem) return failure('Doğrulama anahtarı bulunamadı.', 503);
    if (!await validSignature(pem, signedContent, encodedSignature)) {
      console.warn('admob_ssv_rejected', { reason: 'signature' });
      return failure('Geçersiz AdMob imzası.', 403);
    }

    // AdMob konsolundaki "URL'yi doğrula" test ping'i custom_data/user_id göndermez;
    // bunlar yalnızca gerçek reklamda serverSideVerificationOptions'tan gelir. İmza
    // geçerliyse bu ping'i ödül vermeden 200 ile onaylarız (doğrulama böyle geçer).
    // Güvenlik korunur: geçerli nonce + accountToken olmadan hiçbir ödül verilmez.
    const pingParams = new URLSearchParams(signedContent);
    if (!pingParams.get('custom_data') || !pingParams.get('user_id')) {
      return new Response('ok', { status: 200 });
    }

    const configuredEnv = env as typeof env & { ADMOB_SSV_AD_UNIT_ID?: string; ADMOB_SSV_AD_UNIT_ID_IOS?: string; ADMOB_SSV_REWARD_ITEM?: string; ADMOB_SSV_REWARD_AMOUNT?: string };
    const adUnitIds = [configuredEnv.ADMOB_SSV_AD_UNIT_ID, configuredEnv.ADMOB_SSV_AD_UNIT_ID_IOS].filter(Boolean) as string[];
    const config = { adUnitIds, rewardItem: configuredEnv.ADMOB_SSV_REWARD_ITEM ?? '', rewardAmount: configuredEnv.ADMOB_SSV_REWARD_AMOUNT ?? '' };
    if (config.adUnitIds.length === 0 || !config.rewardItem || !config.rewardAmount) return failure('SSV yapılandırılmamış.', 503);
    let fields: ReturnType<typeof validateSsvFields>;
    const params = new URLSearchParams(signedContent);
    try { fields = validateSsvFields(params, config); }
    catch {
      // Log only field presence and comparison results. Never log a player's
      // token, nonce, transaction ID, or the signed callback URL.
      console.warn('admob_ssv_rejected', {
        reason: 'fields',
        // Ad unit IDs are public identifiers; this reveals the exact format
        // Google sent without exposing account or transaction information.
        observedAdUnit: params.get('ad_unit')?.slice(0, 160) ?? null,
        adUnitMatches: config.adUnitIds.includes(params.get('ad_unit') ?? ''),
        rewardItemMatches: params.get('reward_item') === config.rewardItem,
        rewardAmountMatches: params.get('reward_amount') === config.rewardAmount,
        hasNonce: !!params.get('custom_data'),
        hasAccountToken: !!params.get('user_id'),
        hasTransactionId: !!params.get('transaction_id'),
        timestampValid: Number.isSafeInteger(Number(params.get('timestamp'))),
      });
      return failure('AdMob ödül alanları eşleşmiyor.', 403);
    }
    const { nonce, accountToken, transactionId, timestamp } = fields;
    await ctx.runMutation(nonce.startsWith('wheel-') ? internal.dailyWheel.grantAdSpin
      : nonce.startsWith('chest-') || nonce.startsWith('chest:') ? internal.tkChests.grantAdChest
      : nonce.startsWith('quiz-') || nonce.startsWith('quiz:') ? internal.carQuizAds.grant : internal.ads.grantSsvReward,
    { nonce, accountToken, providerTransactionId: transactionId, callbackTimestamp: timestamp });
    return new Response('ok', { status: 200 });
  } catch {
    return failure('Doğrulama tamamlanamadı.', 500);
  }
});
