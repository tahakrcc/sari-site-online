// Bu sabitler bilinçli olarak eas.json'dan bağımsızdır: yanlışlıkla bir dev
// deployment'ı production profiline yazmak release denetimini geçirmemeli.
export const PRODUCTION_CONVEX_URL = 'https://shocking-rabbit-956.convex.cloud';
export const PRODUCTION_CONVEX_SITE_URL = 'https://shocking-rabbit-956.convex.site';

const MARKERS = [
  'listingSearchReadyAt',
  'vehicleSearchReadyAt',
  'directorySearchReadyAt',
  'gallerySearchReadyAt',
  'directoryCountReadyAt',
  'refundedPromotionsReadyAt',
  'marketBrandAggregationsReadyAt',
  'sellerBrandStatsReadyAt',
];

export function resolveBuildProfile(builds, name, seen = new Set()) {
  if (!name || !builds?.[name] || seen.has(name)) return null;
  const profile = builds[name];
  const parent = profile.extends ? resolveBuildProfile(builds, profile.extends, new Set([...seen, name])) : {};
  if (parent === null) return null;
  return { ...parent, ...profile, env: { ...(parent.env ?? {}), ...(profile.env ?? {}) } };
}

export function requiresProductionCheck(easConfig, buildProfile, releaseCheck, runtimeUrl, runtimeSiteUrl) {
  if (releaseCheck === '1' || runtimeUrl === PRODUCTION_CONVEX_URL || runtimeSiteUrl === PRODUCTION_CONVEX_SITE_URL) return true;
  if (!buildProfile) return false;
  const profile = resolveBuildProfile(easConfig?.build, buildProfile);
  // Tanınmayan profilin güvenlik denetimini atlamasına izin verme.
  if (!profile) return true;
  return profile.environment === 'production'
    || profile.env.EXPO_PUBLIC_CONVEX_URL === PRODUCTION_CONVEX_URL
    || profile.env.EXPO_PUBLIC_CONVEX_SITE_URL === PRODUCTION_CONVEX_SITE_URL;
}

export function assertProductionBackfillTarget(status) {
  if (status?.deploymentUrl !== PRODUCTION_CONVEX_URL) {
    throw new Error('Backfill hedefi beklenen production Convex deployment değil');
  }
}

export function productionTargetFindings(easConfig, buildProfile, runtimeEnv) {
  const findings = [];
  const production = resolveBuildProfile(easConfig?.build, 'production');
  const selected = buildProfile ? resolveBuildProfile(easConfig?.build, buildProfile) : production;
  if (!production || !selected) return ['EAS production build profili veya seçilen profil bulunamadı'];
  const expected = production.env;
  if (expected.EXPO_PUBLIC_CONVEX_URL !== PRODUCTION_CONVEX_URL) findings.push('eas.json: production Convex URL beklenen deployment değil');
  if (expected.EXPO_PUBLIC_CONVEX_SITE_URL !== PRODUCTION_CONVEX_SITE_URL) findings.push('eas.json: production Convex site URL beklenen deployment değil');
  const buildUrl = runtimeEnv.EXPO_PUBLIC_CONVEX_URL ?? selected.env.EXPO_PUBLIC_CONVEX_URL;
  const siteUrl = runtimeEnv.EXPO_PUBLIC_CONVEX_SITE_URL ?? selected.env.EXPO_PUBLIC_CONVEX_SITE_URL;
  if (buildUrl !== PRODUCTION_CONVEX_URL) findings.push('build ortamı production Convex URL kullanmıyor');
  if (siteUrl !== PRODUCTION_CONVEX_SITE_URL) findings.push('build ortamı production Convex site URL kullanmıyor');
  return findings;
}

export async function verifyProductionBackfills(fetchImpl = fetch) {
  const endpoint = `${PRODUCTION_CONVEX_URL}/api/query`;
  const response = await fetchImpl(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ path: 'migrations/releaseBackfillStatus:status', args: {}, format: 'json' }),
    redirect: 'error',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error(`Convex production readiness sorgusu HTTP ${response.status} döndürdü`);
  const result = await response.json();
  const value = result?.value;
  if (result?.status !== 'success' || !value || typeof value !== 'object') {
    throw new Error('Convex production readiness yanıtı geçersiz');
  }
  if (value.deploymentUrl !== PRODUCTION_CONVEX_URL) {
    throw new Error('Convex readiness yanıtı beklenen production deployment kaynağından gelmedi');
  }
  if (value.allReady !== true || MARKERS.some((key) => !Number.isFinite(value[key]) || value[key] <= 0)) {
    throw new Error('Convex production arama, araç arama, oyuncu dizini veya iade backfill işleri tamamlanmamış');
  }
  return value;
}
