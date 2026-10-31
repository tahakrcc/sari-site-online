import { CachedModelWebView } from './CachedModelWebView';
import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import { escapeHtmlAttribute, isAllowedInlineNavigation, safeCameraOrbit, safeCssColor, safeInlineJson } from './webViewSecurity';
import { MODEL_VIEWER_SCRIPT } from './generated/webViewVendorScripts';

// Native fotoğraf stüdyosu: aracı WebView + <model-viewer> ile döndürülebilir gösterir
// ve `capture()` çağrısında o anki görüntüyü model-viewer.toBlob ile alıp base64 data
// URI olarak RN'e (onPhoto) döndürür. three.js RN'de dokuları yükleyemediği için (Image
// yok) tüm 3D WebView'de çalışır; WKWebView react-native-view-shot ile yakalanamadığından
// yakalama model-viewer'ın kendi toBlob'u ile yapılır.
function studioHtml(glbUrl: string, bg: string, cameraOrbit: string): string {
  const safeBg = safeCssColor(bg, '#FFFFFF');
  const safeGlbUrl = escapeHtmlAttribute(glbUrl);
  const safeOrbit = escapeHtmlAttribute(safeCameraOrbit(cameraOrbit));
  // Yerel `npx convex dev` http backend'i için 3D testine izin (prod https, etkilenmez).
  const localHttpOrigin = /^http:\/\//i.test(glbUrl) ? (glbUrl.match(/^http:\/\/[^/]+/i)?.[0] ?? '') : '';
  const extra = localHttpOrigin ? ` ${localHttpOrigin}` : '';
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob: https:${extra}; connect-src https: blob: data:${extra}; worker-src blob:">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${safeBg}}model-viewer{width:100%;height:100%;--poster-color:transparent}</style>
<script>window.__BG=${safeInlineJson(safeBg)};</script>
<script type="module">${MODEL_VIEWER_SCRIPT}</script>
</head><body>
<model-viewer id="mv"
  src="${safeGlbUrl}"
  camera-controls
  interaction-prompt="none"
  shadow-intensity="1"
  exposure="1"
  environment-image="neutral"
  camera-orbit="${safeOrbit}"
  touch-action="pan-y"
></model-viewer>
<script>
var mv=document.getElementById('mv');
mv.addEventListener('load',function(){requestAnimationFrame(function(){requestAnimationFrame(function(){window.ReactNativeWebView.postMessage('READY')})})});
mv.addEventListener('error',function(){window.ReactNativeWebView.postMessage('LOAD_ERROR')});
</script>
</body></html>`;
}

export type StudioHandle = { capture: () => void };

type Props = {
  glbUrl?: string;
  onPhoto: (dataUri: string) => void;
  onReady?: () => void;
  onError?: (message: string) => void;
  backgroundColor?: string;
  cameraOrbit?: string;
};

export const WebViewVehicleStudio = forwardRef<StudioHandle, Props>(
  ({ glbUrl, onPhoto, onReady, onError, backgroundColor = '#FFFFFF', cameraOrbit = '-35deg 78deg auto' }, ref) => {
    const webRef = useRef<WebView>(null);
    const html = useMemo(
      () => (glbUrl ? studioHtml(glbUrl, backgroundColor, cameraOrbit) : `<!doctype html><html><body style="margin:0;background:${backgroundColor}"></body></html>`),
      [glbUrl, backgroundColor, cameraOrbit],
    );
    const source = useMemo(() => ({ html }), [html]);

    useImperativeHandle(ref, () => ({
      capture: () => {
        // model-viewer canvas'ı ŞEFFAF render eder; JPEG'de şeffaf → siyah olur.
        // Bu yüzden şeffaf PNG'yi stüdyo zemin rengine kompozit edip JPEG'e çeviriyoruz.
        webRef.current?.injectJavaScript(
          "(function(){try{var mv=document.getElementById('mv');if(!mv){window.ReactNativeWebView.postMessage('ERR:no-viewer');return;}var png=mv.toDataURL('image/png');var img=new Image();img.onload=function(){var c=document.createElement('canvas');c.width=img.naturalWidth||img.width;c.height=img.naturalHeight||img.height;var ctx=c.getContext('2d');ctx.fillStyle=window.__BG||'#FFFFFF';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,0,0);window.ReactNativeWebView.postMessage(c.toDataURL('image/jpeg',0.85));};img.onerror=function(){window.ReactNativeWebView.postMessage('ERR:img');};img.src=png;}catch(e){window.ReactNativeWebView.postMessage('ERR:'+e);}})();true;",
        );
      },
    }));

    return (
      <CachedModelWebView modelUrls={[glbUrl]}
        ref={webRef}
        originWhitelist={['about:blank']}
        source={source}
        onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)}
        onMessage={(e) => {
          const d = e.nativeEvent.data;
          if (d && d.startsWith('data:image')) onPhoto(d);
          else if (d === 'READY') onReady?.();
          else if (d === 'LOAD_ERROR' || d?.startsWith('ERR:')) onError?.('3D araç yüklenemedi veya fotoğraf alınamadı. Tekrar deneyin.');
        }}
        onError={() => onError?.('3D görünüm yüklenemedi. Bağlantını kontrol edip tekrar dene.')}
        onHttpError={() => onError?.('3D sunucusuna ulaşılamadı. Tekrar dene.')}
        onContentProcessDidTerminate={() => onError?.('3D görünüm kapandı. Tekrar dene.')}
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
  },
);

WebViewVehicleStudio.displayName = 'WebViewVehicleStudio';
