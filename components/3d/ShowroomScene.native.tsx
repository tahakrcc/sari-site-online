import { CachedModelWebView } from './CachedModelWebView';
import { useEffect, useMemo, useRef } from 'react';
import { WebView } from 'react-native-webview';
import type { ShowroomSceneProps } from './ShowroomScene';
import { escapeHtmlAttribute, isAllowedInlineNavigation } from './webViewSecurity';
import { MODEL_VIEWER_SCRIPT } from './generated/webViewVendorScripts';

function showroomHtml(url: string) {
  const localOrigin = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?\//.test(url)
    ? new URL(url).origin : '';
  return `<!doctype html><html><head>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob: https: ${localOrigin}; connect-src https: blob: data: ${localOrigin}; worker-src blob:">
<style>
html,body{margin:0;height:100%;overflow:hidden;background:#101216}
body{background:radial-gradient(ellipse 48% 48% at 50% 50%,#303038 0%,#1B1D24 48%,#101216 100%)}
model-viewer{width:100%;height:100%;opacity:0;--poster-color:transparent;pointer-events:none}
</style><script type="module">${MODEL_VIEWER_SCRIPT}</script></head><body>
<model-viewer src="${escapeHtmlAttribute(url)}" loading="eager" reveal="auto" interaction-prompt="none" environment-image="neutral" exposure="1" shadow-intensity="0.85" shadow-softness="1" camera-orbit="-52deg 76deg auto" field-of-view="30deg"></model-viewer>
<script>
const viewer=document.querySelector('model-viewer');
let frame=null, started=null, playing=false, reduced=false, departure=false, loaded=false, elapsed=0, departed=false;
const post=(value)=>window.ReactNativeWebView?.postMessage(value);
function stop(){if(frame!==null)cancelAnimationFrame(frame);frame=null;started=null;}
function draw(now){
  frame=null;if(!playing||document.hidden||!loaded)return;
  if(started===null)started=now-elapsed;
  elapsed=now-started;
  const t=Math.min(elapsed/2000,1), ease=1-Math.pow(1-t,3);
  viewer.cameraOrbit=(-52+22*ease)+'deg 76deg auto';
  viewer.style.opacity=String(Math.min(elapsed/420,1));
  const exit=departure?Math.max(0,Math.min((elapsed-2000)/1400,1)):0;
  viewer.style.transform='translateX('+(100*exit*exit)+'%)';
  viewer.style.opacity=String(Math.min(elapsed/420,1)*(1-exit));
  if(departure&&exit>=1&&!departed){departed=true;post('DEPARTED');}
  if(t<1||(departure&&exit<1))frame=requestAnimationFrame(draw);
}
window.__showroomReady=()=>loaded;
window.__releaseShowroom=()=>{stop();loaded=false;viewer.removeAttribute('src');};
window.__restoreShowroom=(url)=>{if(viewer.getAttribute('src')!==url){viewer.setAttribute('src',url);}};
window.__showroom=function(play,reduce,depart=departure){
  playing=play;reduced=reduce;departure=depart;stop();
  if(!loaded||!playing)return;
  if(reduced){viewer.cameraOrbit='-30deg 76deg auto';viewer.style.opacity='1';if(departure&&!departed){departed=true;post('DEPARTED');}return;}
  if(!document.hidden)frame=requestAnimationFrame(draw);
};
viewer.addEventListener('load',async()=>{
  await viewer.updateComplete;
  requestAnimationFrame(()=>{loaded=true;post('READY');window.__showroom(playing,reduced);});
});
viewer.addEventListener('error',()=>post('ERROR'));
document.addEventListener('visibilitychange',()=>{stop();if(!document.hidden)window.__showroom(playing,reduced);});
</script></body></html>`;
}

export function ShowroomScene({ glbUrl, playing, departure = false, reducedMotion, onReady, onError, onDepartureComplete }: ShowroomSceneProps) {
  const ref = useRef<WebView>(null);
  const html = useMemo(() => showroomHtml(glbUrl), [glbUrl]);
  const command = `window.__showroom?.(${playing},${reducedMotion},${departure});true;`;
  useEffect(() => {
    ref.current?.injectJavaScript(`window.__restoreShowroom?.(${JSON.stringify(glbUrl)});true;`);
    return () => { ref.current?.injectJavaScript('window.__releaseShowroom?.();true;'); };
  }, [glbUrl]);
  useEffect(() => {
    ref.current?.injectJavaScript(command + "if(window.__showroomReady?.())window.ReactNativeWebView.postMessage('READY');true;");
    return () => { ref.current?.injectJavaScript('window.__showroom?.(false,true,false);true;'); };
  }, [command]);
  return <CachedModelWebView modelUrls={[glbUrl]}
    ref={ref}
    source={{ html }}
    style={{ flex: 1, backgroundColor: '#101216' }}
    originWhitelist={['about:blank']}
    onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)}
    onLoadEnd={() => ref.current?.injectJavaScript(command)}
    onMessage={({ nativeEvent }) => {
      if (nativeEvent.data === 'READY') { ref.current?.injectJavaScript(command); onReady(); }
      if (nativeEvent.data === 'ERROR') onError();
      if (nativeEvent.data === 'DEPARTED') onDepartureComplete?.();
    }}
    onError={onError}
    onContentProcessDidTerminate={onError}
    onRenderProcessGone={onError}
    scrollEnabled={false} bounces={false} javaScriptEnabled
    mixedContentMode="never" allowFileAccess={false}
    setSupportMultipleWindows={false} javaScriptCanOpenWindowsAutomatically={false}
    androidLayerType="hardware"
  />;
}
