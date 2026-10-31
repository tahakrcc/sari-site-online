import { readFileSync } from 'node:fs';
import { productionTargetFindings, requiresProductionCheck, verifyProductionBackfills } from './release-backfill-gate.mjs';

const easConfig = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8'));
const mustCheck = requiresProductionCheck(
  easConfig, process.env.EAS_BUILD_PROFILE, process.env.RELEASE_CHECK,
  process.env.EXPO_PUBLIC_CONVEX_URL, process.env.EXPO_PUBLIC_CONVEX_SITE_URL,
);
if (!mustCheck) {
  console.log('Release readiness check skipped outside the production profile.');
  process.exit(0);
}
// Store builds are needed to complete real-device checks. Keep those release
// requirements for check:release, while validating the build target here.
const buildArtifactOnly = process.env.RELEASE_BUILD_CHECK === '1' && process.env.RELEASE_CHECK !== '1';

const files = ['components/auth/AuthGate.tsx', 'convex/players.ts', 'lib/legal.ts'];
const forbidden = [
  '[YAYIN ÖNCESİ:',
];
const findings = [];
findings.push(...productionTargetFindings(easConfig, process.env.EAS_BUILD_PROFILE, process.env));
for (const file of files) {
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
  for (const marker of forbidden) if (source.includes(marker)) findings.push(`${file}: ${marker}`);
}

const appConfig = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).expo;
if (JSON.stringify(appConfig?.platforms) !== JSON.stringify(['ios', 'android'])) findings.push('app.json: platforms yalnız ["ios","android"] olmalı');
if (appConfig?.ios?.bundleIdentifier !== 'com.sariaraba.app') findings.push('app.json: iOS bundleIdentifier com.sariaraba.app değil');
if (appConfig?.android?.package !== 'com.sariaraba.app') findings.push('app.json: Android package com.sariaraba.app değil');
if (appConfig?.scheme !== 'sariaraba') findings.push('app.json: URL scheme sariaraba değil');
if (!appConfig?.extra?.eas?.projectId) findings.push('app.json: extra.eas.projectId eksik');
if (!appConfig?.plugins?.some((plugin) => plugin === 'expo-notifications' || plugin?.[0] === 'expo-notifications')) {
  findings.push('app.json: expo-notifications config plugin eksik');
}
if (appConfig?.ios?.supportsTablet !== false) findings.push('app.json: iPad desteği için mağaza ekran görüntüleri ve tablet testi gerekir');

if (easConfig?.cli?.appVersionSource !== 'remote') findings.push('eas.json: cli.appVersionSource remote olmalı');
if (easConfig?.build?.production?.autoIncrement !== true) findings.push('eas.json: production autoIncrement true olmalı');
if (easConfig?.build?.production?.android?.buildType !== 'app-bundle') findings.push('eas.json: production Android buildType app-bundle olmalı');

const expectedProducts = [
  'com.sariaraba.app.coins75k',
  'com.sariaraba.app.coins160k',
  'com.sariaraba.app.coins425k',
  'com.sariaraba.app.coins900k',
  'com.sariaraba.app.coins2m',
];
const productSource = readFileSync(new URL('../shared/storeProducts.ts', import.meta.url), 'utf8');
const configuredProducts = [...productSource.matchAll(/productId:\s*'([^']+)'/g)].map((match) => match[1]);
if (JSON.stringify(configuredProducts) !== JSON.stringify(expectedProducts)) findings.push('shared/storeProducts.ts: beş production product ID tam liste/sırayla eşleşmiyor');

const productionBuildEnv = easConfig?.build?.production?.env ?? {};
const configuredEnvironmentValue = (name) => process.env[name] ?? productionBuildEnv[name];
const requiredEnvironment = [
  'APPLE_APP_ID',
  'APPLE_IAP_ISSUER_ID',
  'APPLE_IAP_KEY_ID',
  'APPLE_IAP_PRIVATE_KEY',
  'GOOGLE_PLAY_SERVICE_ACCOUNT_JSON',
  'ADMIN_ACCESS_CODE_SECRET',
  'ADMIN_LOGIN_CONTEXT_SECRET',
  'SIGNUP_PROOF_SECRET',
  'TURNSTILE_SITE_KEY',
  'TURNSTILE_SECRET_KEY',
  'ADMOB_SSV_AD_UNIT_ID',
  'ADMOB_SSV_REWARD_ITEM',
  'ADMOB_SSV_REWARD_AMOUNT',
];
if (!buildArtifactOnly) {
  for (const name of requiredEnvironment) if (!configuredEnvironmentValue(name)) findings.push(`ortam değişkeni eksik: ${name}`);
}
for (const name of [
  'EXPO_PUBLIC_ADMOB_APP_ID_ANDROID',
  'EXPO_PUBLIC_ADMOB_APP_ID_IOS',
  'EXPO_PUBLIC_ADMOB_REWARDED_ANDROID',
  'EXPO_PUBLIC_ADMOB_REWARDED_IOS',
  'EXPO_PUBLIC_SIGNUP_VERIFICATION_URL',
]) {
  if (!configuredEnvironmentValue(name)) findings.push(`production build değişkeni eksik: ${name}`);
}
const configuredAppIds = [configuredEnvironmentValue('EXPO_PUBLIC_ADMOB_APP_ID_ANDROID'), configuredEnvironmentValue('EXPO_PUBLIC_ADMOB_APP_ID_IOS')];
if (configuredAppIds.some((id) => id?.startsWith('ca-app-pub-3940256099942544'))) {
  findings.push('AdMob: Google örnek uygulama kimliği production için kullanılamaz');
}
if (!buildArtifactOnly) {
  if (process.env.RELEASE_BACKEND_VERIFIED !== '1') findings.push('RELEASE_BACKEND_VERIFIED=1 eksik: Convex production env adları ve callback yapılandırması doğrulanmalı');
  if (process.env.RELEASE_BACKFILLS_VERIFIED !== '1') findings.push('RELEASE_BACKFILLS_VERIFIED=1 eksik: production backend yayımlandıktan sonra arama, dizin, iade ve ilan özet backfill işleri scripts/run-release-backfills.mjs --prod ile tamamlanıp --verify-only ile doğrulanmalı');
  if (process.env.FIRST_OWNER_ACCESS_VERIFIED !== '1') findings.push('FIRST_OWNER_ACCESS_VERIFIED=1 eksik: ilk owner immutable kimlikle provision edilip mobile access code doğrulanmalı');
  if (process.env.APPLE_FIVE_PRODUCTS_SANDBOX_VERIFIED !== '1') findings.push('APPLE_FIVE_PRODUCTS_SANDBOX_VERIFIED=1 eksik: Apple beş consumable ürün sandbox purchase/replay/refund ile test edilmeli');
  if (process.env.APPLE_NOTIFICATIONS_V2_VERIFIED !== '1') findings.push('APPLE_NOTIFICATIONS_V2_VERIFIED=1 eksik: Apple App Store Server Notifications V2 doğrulanmalı');
  if (process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_VERIFIED !== '1') findings.push('GOOGLE_PLAY_SERVICE_ACCOUNT_VERIFIED=1 eksik: Google service account erişimi doğrulanmalı');
  if (process.env.GOOGLE_PLAY_FIVE_PRODUCTS_VERIFIED !== '1') findings.push('GOOGLE_PLAY_FIVE_PRODUCTS_VERIFIED=1 eksik: Google beş in-app product license tester ile test edilmeli');
  if (process.env.GOOGLE_PLAY_REFUND_RECONCILIATION_VERIFIED !== '1') findings.push('GOOGLE_PLAY_REFUND_RECONCILIATION_VERIFIED=1 eksik: güvenli RTDN veya voided-purchase reconciliation doğrulanmadan Android release kapalıdır');
  if (process.env.ADMOB_SSV_CALLBACK_CONFIRMED !== '1') findings.push('ADMOB_SSV_CALLBACK_CONFIRMED=1 eksik: AdMob SSV URL, ad unit ve reward doğrulanmalı');
  if (process.env.PUSH_TICKETS_RECEIPTS_VERIFIED !== '1') findings.push('PUSH_TICKETS_RECEIPTS_VERIFIED=1 eksik: gerçek cihaz push ticket/receipt ve DeviceNotRegistered cleanup doğrulanmalı');
  if (process.env.LEGAL_CONTENT_APPROVED !== '1') findings.push('LEGAL_CONTENT_APPROVED=1 eksik: KVKK/gizlilik/kullanım metinleri hukukça tamamlanmalı');
  if (process.env.REAL_DEVICE_SMOKE_E2E_VERIFIED !== '1') findings.push('REAL_DEVICE_SMOKE_E2E_VERIFIED=1 eksik: iOS ve Android gerçek cihaz smoke/e2e geçmeli');
  if (process.env.MONITORING_RUNBOOK_ACKNOWLEDGED !== '1') findings.push('MONITORING_RUNBOOK_ACKNOWLEDGED=1 eksik: Convex Logs ve uygulama içi olay müdahalesi atanmalı');
  if (process.env.BACKUP_RUNBOOK_ACKNOWLEDGED !== '1') findings.push('BACKUP_RUNBOOK_ACKNOWLEDGED=1 eksik: kullanıcı kontrollü snapshot saklama işi kurulmalı');
  if (process.env.RESTORE_DRILL_VERIFIED !== '1') findings.push('RESTORE_DRILL_VERIFIED=1 eksik: disposable non-production hedefte restore/count/sample doğrulanmalı');
  if (process.env.SIGNUP_PROOF_FLOW_VERIFIED !== '1') findings.push('SIGNUP_PROOF_FLOW_VERIFIED=1 eksik: Turnstile kayıt kanıtı iOS ve Android gerçek cihazda doğrulanmalı');
  if (process.env.EAS_IOS_SUBMIT_CREDENTIALS_VERIFIED !== '1') findings.push('EAS_IOS_SUBMIT_CREDENTIALS_VERIFIED=1 eksik: ascAppId ve App Store Connect submit yetkisi doğrulanmalı');
  if (process.env.EAS_ANDROID_SUBMIT_CREDENTIALS_VERIFIED !== '1') findings.push('EAS_ANDROID_SUBMIT_CREDENTIALS_VERIFIED=1 eksik: Play service account submit yetkisi doğrulanmalı');
}

if (!findings.length && !buildArtifactOnly) {
  try {
    await verifyProductionBackfills();
  } catch (error) {
    findings.push(`Convex production backfill doğrulaması başarısız: ${error instanceof Error ? error.message : 'bilinmeyen hata'}`);
  }
}

if (findings.length) {
  console.error('Production build blocked: release requirements are incomplete.');
  for (const finding of findings) console.error(`- ${finding}`);
  process.exit(1);
}
console.log(buildArtifactOnly ? 'Production build configuration verified; store release is not approved yet.' : 'Release readiness and production backfills verified.');
