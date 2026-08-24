import { useMemo } from 'react';
import { View, StyleSheet, ActivityIndicator } from 'react-native';
import { WebView } from 'react-native-webview';
import { colors } from '@/constants/theme';

// Native'de dokulu (textured/WebP) glb modellerini göstermek için 3D'yi bir WebView
// içinde Google <model-viewer> ile render eder. three.js React Native'de gömülü
// dokuları yükleyemiyor (`Image` API yok); WebView tam tarayıcı motoru olduğu için
// Image/WebP/WebGL sorunsuz çalışır. Model glb'si Convex URL'sinden çekilir.
function buildHtml(glbUrl: string, bg: string): string {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>
  html,body{margin:0;padding:0;height:100%;background:${bg};overflow:hidden}
  model-viewer{width:100%;height:100%;--poster-color:transparent}
</style>
<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"></script>
</head><body>
<model-viewer
  src="${glbUrl}"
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
      originWhitelist={['*']}
      source={{ html }}
      style={{ flex: 1, backgroundColor }}
      scrollEnabled={false}
      bounces={false}
      javaScriptEnabled
      domStorageEnabled
      allowsInlineMediaPlayback
      androidLayerType="hardware"
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
