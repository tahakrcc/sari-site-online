import { useMemo } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/constants/theme';
import { escapeHtmlAttribute, isAllowedInlineNavigation, safeCssColor } from './webViewSecurity';
import { MODEL_VIEWER_SCRIPT } from './generated/webViewVendorScripts';

// Native'de dokulu (textured/WebP) glb modellerini göstermek için 3D'yi bir WebView
// içinde Google <model-viewer> ile render eder. three.js React Native'de gömülü
// dokuları yükleyemiyor (`Image` API yok); WebView tam tarayıcı motoru olduğu için
// Image/WebP/WebGL sorunsuz çalışır. Model glb'si Convex URL'sinden çekilir.
function buildHtml(glbUrl: string, bg: string): string {
  const safeBg = safeCssColor(bg, '#E9EBEE');
  const safeGlbUrl = escapeHtmlAttribute(glbUrl);
  // Üretimde model URL'i https (Convex cloud). Yerel `npx convex dev` backend'i
  // http://127.0.0.1'den sunar; yalnız o durumda ilgili http origin'ini CSP'ye
  // ekleyip yerel 3D testine izin ver. Prod https olduğundan etkilenmez.
  const localHttpOrigin = /^http:\/\//i.test(glbUrl) ? (glbUrl.match(/^http:\/\/[^/]+/i)?.[0] ?? '') : '';
  const connectSrc = `connect-src https: blob: data:${localHttpOrigin ? ` ${localHttpOrigin}` : ''}`;
  const imgSrc = `img-src data: blob: https:${localHttpOrigin ? ` ${localHttpOrigin}` : ''}`;
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; ${imgSrc}; ${connectSrc}; worker-src blob:">
<style>
  html,body{margin:0;padding:0;height:100%;background:${safeBg};overflow:hidden}
  model-viewer{width:100%;height:100%;--poster-color:transparent}
</style>
<script type="module">${MODEL_VIEWER_SCRIPT}</script>
</head><body>
<model-viewer
  src="${safeGlbUrl}"
  camera-controls
  auto-rotate
  auto-rotate-delay="0"
  rotation-per-second="24deg"
  interaction-prompt="none"
  shadow-intensity="1"
  exposure="1"
  environment-image="neutral"
  camera-orbit="-30deg 75deg auto"
  touch-action="pan-y"
></model-viewer>
</body></html>`;
}

type Props = {
  glbUrl?: string;
  backgroundColor?: string;
};

export function WebViewVehicleViewer({ glbUrl, backgroundColor = '#E9EBEE' }: Props) {
  const html = useMemo(() => (glbUrl ? buildHtml(glbUrl, backgroundColor) : null), [glbUrl, backgroundColor]);

  if (!html) {
    return (
      <View style={[styles.center, { backgroundColor }]}>
        <ActivityIndicator color={colors.brandBlue} />
      </View>
    );
  }

  return (
    <WebView
      originWhitelist={['about:blank']}
      source={{ html }}
      onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)}
      style={{ flex: 1, backgroundColor }}
      scrollEnabled={false}
      bounces={false}
      javaScriptEnabled
      domStorageEnabled
      setSupportMultipleWindows={false}
      javaScriptCanOpenWindowsAutomatically={false}
      mixedContentMode="never"
      allowFileAccess={false}
      allowsInlineMediaPlayback
      androidLayerType="hardware"
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
