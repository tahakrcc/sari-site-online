vi.mock('@/lib/galleryAssetCache', () => ({ acquireGalleryResource: vi.fn() }));
vi.mock('@/lib/modelFileSource', () => ({ acquireModelFile: vi.fn() }));
import React from 'react';
import { beforeEach, expect, it, vi } from 'vitest';
const s = vi.hoisted(() => ({ effects: [] as (() => void | (() => void))[] }));
vi.mock('react', async original => ({ ...await original<typeof import('react')>(),
  useRef: (current: unknown) => ({ current }), useMemo: (fn: () => unknown) => fn(),
  useEffect: (fn: () => void | (() => void)) => s.effects.push(fn),
}));
vi.mock('react-native-webview', () => ({ WebView: 'NativeWebView' }));
vi.mock('@/lib/modelWebViewBridge', () => ({ modelBridgeScript: '', createModelBridge: () => ({ dispose: vi.fn(), receive: vi.fn(), syncAllowed: vi.fn() }) }));
import { CachedModelWebView } from './CachedModelWebView';
import { modelLoadMetricsSnapshot, resetModelLoadMetrics } from '@/lib/modelLoadMetrics';
vi.stubGlobal('React', React);
beforeEach(() => { s.effects = []; resetModelLoadMetrics(); });
function mount(extra = {}) {
  const element = (CachedModelWebView as any).render({ source: { html: '<html><head></head></html>' }, modelUrls: ['https://example.com/car'], ...extra }, null);
  const cleanup = s.effects.map(fn => fn());
  return { props: element.props, close: () => cleanup.forEach(fn => { if (fn) fn(); }) };
}
it('counts model ready once, preserves the caller handler and ignores image capture messages', () => {
  const message = vi.fn(); const { props, close } = mount({ onMessage: message });
  props.onLoadStart({});
  for (const data of ['model-ready', 'model-ready', 'data:image/jpeg;base64,abc']) props.onMessage({ nativeEvent: { data } });
  close();
  expect(modelLoadMetricsSnapshot().viewer).toMatchObject({ started: 1, succeeded: 1, failed: 0, cancelled: 0 });
  expect(message).toHaveBeenCalledTimes(3);
});
it.each(['onError', 'onHttpError', 'onContentProcessDidTerminate', 'onRenderProcessGone'])('counts native failure once and forwards %s', event => {
  const handler = vi.fn(); const { props, close } = mount({ [event]: handler }); props.onLoadStart({});
  props[event]({}); close();
  expect(modelLoadMetricsSnapshot().viewer).toMatchObject({ failed: 1, cancelled: 0 }); expect(handler).toHaveBeenCalledOnce();
});
it('records closing a pending viewer as cancellation and treats reload as a new attempt', () => {
  const { props, close } = mount(); props.onLoadStart({}); props.onLoadStart({});
  props.onMessage({ nativeEvent: { data: 'READY' } }); close();
  expect(modelLoadMetricsSnapshot().viewer).toMatchObject({ started: 2, cancelled: 1, succeeded: 1 });
});
it('excludes district scene readiness because it does not mean cars are ready', () => {
  const { props, close } = mount({ measureReady: false }); props.onLoadStart({}); props.onMessage({ nativeEvent: { data: 'READY' } }); close();
  expect(modelLoadMetricsSnapshot().viewer.started).toBe(0);
});
