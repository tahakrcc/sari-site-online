import { forwardRef, useImperativeHandle, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';

// Native fotoğraf stüdyosu: aracı WebView + <model-viewer> ile döndürülebilir gösterir
// ve `capture()` çağrısında o anki görüntüyü model-viewer.toBlob ile alıp base64 data
// URI olarak RN'e (onPhoto) döndürür. three.js RN'de dokuları yükleyemediği için (Image
// yok) tüm 3D WebView'de çalışır; WKWebView react-native-view-shot ile yakalanamadığından
// yakalama model-viewer'ın kendi toBlob'u ile yapılır.
function studioHtml(glbUrl: string, bg: string): string {
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>html,body{margin:0;padding:0;height:100%;overflow:hidden;background:${bg}}model-viewer{width:100%;height:100%;--poster-color:transparent}</style>
<script>window.__BG=${JSON.stringify(bg)};</script>
<script type="module" src="https://ajax.googleapis.com/ajax/libs/model-viewer/3.5.0/model-viewer.min.js"></script>
</head><body>
<model-viewer id="mv"
  src="${glbUrl}"
  camera-controls
  interaction-prompt="none"
  shadow-intensity="1"
  exposure="1"
  environment-image="neutral"
  camera-orbit="-35deg 78deg auto"
  touch-action="pan-y"
></model-viewer>
</body></html>`;
}

export type StudioHandle = { capture: () => void };

type Props = {
  glbUrl?: string;
  onPhoto: (dataUri: string) => void;
  backgroundColor?: string;
};

export const WebViewVehicleStudio = forwardRef<StudioHandle, Props>(
  ({ glbUrl, onPhoto, backgroundColor = '#FFFFFF' }, ref) => {
    const webRef = useRef<WebView>(null);
    const html = useMemo(
      () => (glbUrl ? studioHtml(glbUrl, backgroundColor) : `<!doctype html><html><body style="margin:0;background:${backgroundColor}"></body></html>`),
      [glbUrl, backgroundColor],
    );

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
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        onMessage={(e) => {
          const d = e.nativeEvent.data;
          if (d && d.startsWith('data:image')) onPhoto(d);
        }}
        style={{ flex: 1, backgroundColor }}
        scrollEnabled={false}
        bounces={false}
        javaScriptEnabled
        domStorageEnabled
        allowsInlineMediaPlayback
        androidLayerType="hardware"
      />
    );
  },
);

WebViewVehicleStudio.displayName = 'WebViewVehicleStudio';
