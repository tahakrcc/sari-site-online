import { acquireGalleryResource, type GalleryResource } from '@/lib/galleryAssetCache';
import { acquireModelFile } from '@/lib/modelFileSource';
import { startModelTiming } from '@/lib/modelLoadMetrics';
import { forwardRef, useEffect, useMemo, useRef } from 'react';
import { WebView, type WebViewProps } from 'react-native-webview';
import { createModelBridge, modelBridgeScript } from '@/lib/modelWebViewBridge';
import { safeInlineJson } from './webViewSecurity';

type Props = WebViewProps & { modelUrls: (string | undefined)[]; source: { html: string }; measureReady?: boolean; galleryResources?: GalleryResource[] };
export const CachedModelWebView = forwardRef<WebView, Props>(function CachedModelWebView(
  { modelUrls, galleryResources = [], source, onMessage, onLoadEnd, onLoadStart, onError, onHttpError, onContentProcessDidTerminate, onRenderProcessGone, measureReady = true, ...props }, forwardedRef,
) {
  const finishMeasurement = useRef<ReturnType<typeof startModelTiming> | null>(null);
  const ref = useRef<WebView | null>(null);
  const urls = useRef<string[]>([]);
  urls.current = modelUrls.filter((url): url is string => !!url && /^https?:\/\//.test(url));
  const resources = useRef(galleryResources);
  resources.current = galleryResources;
  const acquire = (url: string) => {
    const resource = resources.current.find(resource => resource.url === url);
    return resource ? acquireGalleryResource(resource) : acquireModelFile(url);
  };
  const urlsKey = JSON.stringify(urls.current);
  const bridge = useRef<ReturnType<typeof createModelBridge> | null>(null);
  // A changing district's car list updates the allowlist without resetting its camera/scene.
  const cachedSource = useMemo(() => ({ html: source.html.replace('<head>',
    `<head><script>window.__cachedModelUrls=${safeInlineJson(urls.current)};</script>${modelBridgeScript}`) }), [source.html]);
  useEffect(() => {
    const current = createModelBridge(() => urls.current, script => ref.current?.injectJavaScript(script), acquire);
    bridge.current = current;
    return () => { finishMeasurement.current?.('cancelled'); current.dispose(); bridge.current?.dispose(); bridge.current = null; };
  }, [cachedSource]);
  const updateUrls = () => ref.current?.injectJavaScript(`window.__cachedModelUrls=${safeInlineJson(urls.current)};true;`);
  useEffect(() => { updateUrls(); bridge.current?.syncAllowed(); }, [urlsKey]);
  return <WebView {...props} ref={value => {
    ref.current = value;
    if (typeof forwardedRef === 'function') forwardedRef(value);
    else if (forwardedRef) forwardedRef.current = value;
  }} source={cachedSource} onLoadStart={event => {
    finishMeasurement.current?.('cancelled');
    finishMeasurement.current = measureReady && urls.current.length ? startModelTiming('viewer') : null;
    bridge.current?.dispose();
    bridge.current = createModelBridge(() => urls.current, script => ref.current?.injectJavaScript(script), acquire);
    onLoadStart?.(event);
  }} onLoadEnd={event => { updateUrls(); onLoadEnd?.(event); }}
    onMessage={event => {
      if (event.nativeEvent.data.startsWith('MODEL_CACHE:')) void bridge.current?.receive(event.nativeEvent.data);
      else {
        const data = event.nativeEvent.data;
        if (data === 'READY' || data === 'model-ready') finishMeasurement.current?.('success');
        else if (data === 'ERROR' || data === 'LOAD_ERROR' || data === 'model-error' || data.startsWith('ERR:')) finishMeasurement.current?.('error');
        onMessage?.(event);
      }
    }}
    onError={event => { finishMeasurement.current?.('error'); onError?.(event); }}
    onHttpError={event => { finishMeasurement.current?.('error'); onHttpError?.(event); }}
    onContentProcessDidTerminate={event => { finishMeasurement.current?.('error'); onContentProcessDidTerminate?.(event); }}
    onRenderProcessGone={event => { finishMeasurement.current?.('error'); onRenderProcessGone?.(event); }} />;
});
