import { CachedModelWebView } from '../3d/CachedModelWebView';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { MODEL_VIEWER_SCRIPT } from '@/components/3d/generated/webViewVendorScripts';
import { escapeHtmlAttribute, isAllowedInlineNavigation, safeInlineJson } from '@/components/3d/webViewSecurity';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';
import { vehicleCatalog, vehicleModelSlug } from '@/data/catalog';
import { DEFAULT_VEHICLE_FOOTPRINT, DEFAULT_VEHICLE_MAX_HEIGHT, VEHICLE_CATEGORY_FOOTPRINT, VEHICLE_CATEGORY_MAX_HEIGHT } from '@/shared/vehicleFootprint';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useVehicleModelUrls } from '@/hooks/useVehicleModel';
import { scheduleModelPrefetch } from '@/lib/modelPrefetch';

type DuelVehicle = { brand: string; model: string };

type Props = {
  left: DuelVehicle;
  right: DuelVehicle;
  next?: { left: DuelVehicle; right: DuelVehicle };
  deferred?: boolean;
};

function localOrigins(urls: string[]) {
  return [...new Set(urls.flatMap((url) => {
    if (!/^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//iu.test(url)) return [];
    try { return [new URL(url).origin]; } catch { return []; }
  }))].join(' ');
}

function categoryForVehicle(vehicle: DuelVehicle): string | undefined {
  return vehicleCatalog.find((brand) => brand.name === vehicle.brand)?.models.find((model) => model.name === vehicle.model)?.category;
}

function comparisonHtml(leftUrl: string, rightUrl: string, categories: [string | undefined, string | undefined]) {
  const origins = localOrigins([leftUrl, rightUrl]);
  const sizing = safeInlineJson({ categories, footprints: VEHICLE_CATEGORY_FOOTPRINT, heights: VEHICLE_CATEGORY_MAX_HEIGHT, defaultFootprint: DEFAULT_VEHICLE_FOOTPRINT, defaultHeight: DEFAULT_VEHICLE_MAX_HEIGHT });
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob: https: ${origins}; connect-src https: blob: data: ${origins}; worker-src blob:">
<style>
html,body{margin:0;height:100%;overflow:hidden;background:#f5f8f9}
.stage{display:flex;height:100%;position:relative;background:radial-gradient(ellipse at center,#fff 0%,#edf3f5 72%,#e4ebee 100%)}
.stage:after{content:"";position:absolute;left:50%;top:14%;bottom:14%;width:1px;background:#cfdae0}
model-viewer{width:50%;height:100%;--poster-color:transparent;pointer-events:none}
.left{transform:scaleX(-1)}
.loading{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#667780;font:700 11px system-ui;background:#f5f8f9;z-index:2}
</style>
<script type="module">${MODEL_VIEWER_SCRIPT}</script></head><body>
<div class="stage">
  <model-viewer class="left" src="${escapeHtmlAttribute(leftUrl)}" loading="eager" reveal="auto" auto-rotate auto-rotate-delay="0" rotation-per-second="18deg" interaction-prompt="none" environment-image="neutral" exposure="1" shadow-intensity="0.9" shadow-softness="1" camera-orbit="-34deg 76deg 14m" field-of-view="31deg"></model-viewer>
  <model-viewer src="${escapeHtmlAttribute(rightUrl)}" loading="eager" reveal="auto" auto-rotate auto-rotate-delay="0" rotation-per-second="18deg" interaction-prompt="none" environment-image="neutral" exposure="1" shadow-intensity="0.9" shadow-softness="1" camera-orbit="34deg 76deg 14m" field-of-view="31deg"></model-viewer>
  <div class="loading">3D araçlar hazırlanıyor…</div>
</div>
<script>
const viewers=[...document.querySelectorAll('model-viewer')];const sizing=${sizing};let loaded=0;let failed=false;
viewers.forEach((viewer,index)=>{
  viewer.addEventListener('load',()=>{
    const dimensions=viewer.getDimensions();const category=sizing.categories[index];
    const footprint=Math.max(dimensions.x,dimensions.z)||1;
    const target=sizing.footprints[category]||sizing.defaultFootprint;
    const maxHeight=sizing.heights[category]||sizing.defaultHeight;
    const scale=Math.min(target/footprint,maxHeight/(dimensions.y||1));
    viewer.setAttribute('scale',scale+' '+scale+' '+scale);
    viewer.updateFraming();viewer.jumpCameraToGoal();
    loaded+=1;if(loaded===viewers.length){document.querySelector('.loading')?.remove();window.ReactNativeWebView?.postMessage('READY')}
  });
  viewer.addEventListener('error',()=>{if(!failed){failed=true;window.ReactNativeWebView?.postMessage('ERROR')}});
});
</script></body></html>`;
}

export function Duel3DComparison(props: Props) {
  const active = useScreenActive();
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState(false);
  if (!active) return <View style={styles.stage} />;
  if (props.deferred && !opened) return <Pressable accessibilityRole="button" accessibilityLabel="Eşleşmenin 3D araçlarını göster" onPress={() => setOpened(true)} style={styles.deferred}><Text style={styles.deferredTitle}>{props.left.brand} {props.left.model} · {props.right.brand} {props.right.model}</Text><Text style={styles.deferredAction}>3D karşılaştırmayı aç</Text></Pressable>;
  return <ActiveComparison key={JSON.stringify([props.left, props.right, attempt])} {...props} onRetry={() => setAttempt(value => value + 1)} />;
}

function ActiveComparison({ left, right, next, onRetry }: Props & { onRetry: () => void }) {
  const slugs = useMemo(
    () => [
      vehicleModelSlug(left.brand, left.model), vehicleModelSlug(right.brand, right.model),
      next ? vehicleModelSlug(next.left.brand, next.left.model) : undefined,
      next ? vehicleModelSlug(next.right.brand, next.right.model) : undefined,
    ],
    [left.brand, left.model, right.brand, right.model, next?.left.brand, next?.left.model, next?.right.brand, next?.right.model],
  );
  const [leftUrl, rightUrl, nextLeftUrl, nextRightUrl] = useVehicleModelUrls(slugs);
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (ready || failed) return;
    const timer = setTimeout(() => setFailed(true), 30_000);
    return () => clearTimeout(timer);
  }, [ready, failed]);
  useEffect(() => {
    if (!ready || !next) return;
    const urls = [...new Set([nextLeftUrl, nextRightUrl].filter((url): url is string => !!url && url !== leftUrl && url !== rightUrl))];
    const cancel = urls.map((url) => scheduleModelPrefetch(url));
    return () => cancel.forEach((stop) => stop());
  }, [ready, next?.left.brand, next?.left.model, next?.right.brand, next?.right.model, nextLeftUrl, nextRightUrl, leftUrl, rightUrl]);
  const html = useMemo(
    () => leftUrl && rightUrl ? comparisonHtml(leftUrl, rightUrl, [categoryForVehicle(left), categoryForVehicle(right)]) : undefined,
    [leftUrl, rightUrl, left.brand, left.model, right.brand, right.model],
  );

  if (failed || !slugs[0] || !slugs[1]) {
    return <View style={styles.fallback}><Text style={styles.fallbackText}>Araçlar yüklenemedi.</Text><Pressable accessibilityRole="button" onPress={onRetry} style={{ padding: 14 }}><Text>Tekrar dene</Text></Pressable></View>;
  }
  if (!html) {
    return <View style={styles.fallback}><ActivityIndicator color={colors.brandBlue} /><Text style={styles.loadingText}>3D araçlar yükleniyor</Text></View>;
  }
  return (
    <View style={styles.stage}>
      <CachedModelWebView modelUrls={[leftUrl, rightUrl]}
        key={`${leftUrl}|${rightUrl}`}
        source={{ html }}
        originWhitelist={['about:blank']}
        onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)}
        onMessage={({ nativeEvent }) => { if (nativeEvent.data === 'ERROR') setFailed(true); else if (nativeEvent.data === 'READY') setReady(true); }}
        onError={() => setFailed(true)}
        onContentProcessDidTerminate={() => setFailed(true)}
        onRenderProcessGone={() => setFailed(true)}
        style={styles.webview}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        domStorageEnabled
        mixedContentMode="never"
        allowFileAccess={false}
        setSupportMultipleWindows={false}
        javaScriptCanOpenWindowsAutomatically={false}
        androidLayerType="hardware"
      />
      <View pointerEvents="none" style={styles.vsBadge}><Text style={styles.vsText}>VS</Text></View>
    </View>
  );
}

const styles = StyleSheet.create({
  stage: { height: 132, overflow: 'hidden', backgroundColor: '#F5F8F9', borderBottomWidth: 1, borderBottomColor: colors.border },
  deferred: { height: 132, alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: 16, backgroundColor: '#F5F8F9', borderBottomWidth: 1, borderBottomColor: colors.border },
  deferredTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', textAlign: 'center' },
  deferredAction: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  webview: { flex: 1, backgroundColor: '#F5F8F9' },
  fallback: { height: 132, alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: '#F5F8F9', borderBottomWidth: 1, borderBottomColor: colors.border },
  fallbackText: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  loadingText: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  vsBadge: { position: 'absolute', left: '50%', top: '50%', width: 34, height: 34, marginLeft: -17, marginTop: -17, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 2, borderColor: colors.primary },
  vsText: { color: colors.primaryDark, fontSize: 10, fontWeight: '900' },
});
