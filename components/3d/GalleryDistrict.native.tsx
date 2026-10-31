import { galleryVisualPackage, galleryVisualState } from '@/shared/galleryVisual';
import { CachedModelWebView } from './CachedModelWebView';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { Pressable, View, } from 'react-native';
import { useNetworkStatus } from '@/providers/NetworkStatusProvider';
import { useEffect, useMemo, useRef, useState } from 'react';
import { WebView } from 'react-native-webview';
import { galleryDistrictHtml, DistrictGallery, DistrictCar, DistrictView } from './galleryDistrictScene';
import { isAllowedInlineNavigation, safeInlineJson } from './webViewSecurity';
export type GalleryDistrictProps = { galleries: DistrictGallery[]; cars?: DistrictCar[]; selected: number; initialView?: DistrictView; onView?: (view: DistrictView) => void; onSelect: (index: number) => void; onOpen: (index: number) => void; onVehicle?: (id: string) => void; onInitialReady?: () => void; onReady?: (ownerId: string) => void; onError: () => void; transitionDirection?: -1 | 1; reducedMotion?: boolean };
export function GalleryDistrict({ galleries, cars = [], selected, initialView, onView, onSelect, onOpen, onVehicle, onInitialReady, onReady, onError, transitionDirection = 1, reducedMotion = false }: GalleryDistrictProps) {
  const buildingPackage = useMemo(() => galleryVisualPackage(), []);
  const [failedCars, setFailedCars] = useState<DistrictCar[]>([]);
  const carFailed = failedCars.some(failed => cars.some(car => car.id === failed.id && car.index === failed.index && car.url === failed.url));
  const retryCars = () => { setFailedCars([]); ref.current?.injectJavaScript('window.retryCars?.();true;'); };
  const { status } = useNetworkStatus();
  const ref = useRef<WebView>(null);
  useEffect(() => { if (status === 'online') retryCars(); }, [status]);
  const reportedSelection = useRef<number | undefined>(undefined);
  const source = useMemo(() => ({ html: galleryDistrictHtml(galleries) }), []);
  const initialOwnerId = useRef(galleries[0]?.ownerId);
  const ready = useRef(false);
  const requestedOwnerId = useRef(initialOwnerId.current);
  const nextGallery = galleries[0];
  const nextState = nextGallery ? galleryVisualState(nextGallery, nextGallery.equippedCustomizationIds) : undefined;
  const visitCommand = nextGallery && nextState
    ? `window.visitGallery?.(${safeInlineJson(nextGallery)},${safeInlineJson(nextState)},${transitionDirection},${reducedMotion});true;`
    : undefined;
  useEffect(() => {
    if (!ready.current || !visitCommand || !nextGallery || requestedOwnerId.current === nextGallery.ownerId) return;
    requestedOwnerId.current = nextGallery.ownerId;
    ref.current?.injectJavaScript(visitCommand);
  }, [nextGallery?.ownerId, visitCommand]);
  const carsKey = JSON.stringify(cars);
  const injectCars = () => {
    if (!ready.current) return;
    ref.current?.injectJavaScript(`window.updateCars?.(${safeInlineJson(cars)});true;`);
  };
  useEffect(() => { if (reportedSelection.current !== selected) ref.current?.injectJavaScript(`window.selectGallery?.(${Number.isInteger(selected) ? selected : 0});true;`); reportedSelection.current = undefined; }, [selected]);
  useEffect(injectCars, [carsKey]);
  return <View style={{ flex: 1 }}><CachedModelWebView measureReady={false} modelUrls={[...cars.map(car => car.url), ...buildingPackage.resources.map(r => r.url)]} galleryResources={buildingPackage.resources} ref={ref} source={source} style={{ flex: 1, backgroundColor: '#F5F5F5' }} originWhitelist={['about:blank']} onShouldStartLoadWithRequest={({ url }) => isAllowedInlineNavigation(url)} scrollEnabled={false} bounces={false} allowFileAccess={false} mixedContentMode="never" javaScriptCanOpenWindowsAutomatically={false} setSupportMultipleWindows={false} onLoadStart={() => { ready.current = false; requestedOwnerId.current = initialOwnerId.current; }} onError={onError} onContentProcessDidTerminate={onError} onMessage={event => {
    try {
      const message = JSON.parse(event.nativeEvent.data);
      if (message.type === 'error') return onError();
      if (message.type === 'carErrors' && Array.isArray(message.cars)) { setFailedCars(message.cars.filter((car: DistrictCar) => car && typeof car.id === 'string' && Number.isInteger(car.index) && typeof car.url === 'string')); return; }
      if (message.type === 'ready') {
        ready.current = true;
        onInitialReady?.();
        ref.current?.injectJavaScript(initialView ? `window.restoreView?.(${safeInlineJson(initialView)});true;` : `window.selectGallery?.(${selected});true;`);
        if (visitCommand && nextGallery && requestedOwnerId.current !== nextGallery.ownerId) {
          requestedOwnerId.current = nextGallery.ownerId;
          ref.current?.injectJavaScript(visitCommand);
        }
        injectCars();
        return;
      }
      if (message.type === 'arrived') { if (typeof message.ownerId === 'string') onReady?.(message.ownerId); return; }
      if (!Number.isInteger(message.index) || !galleries[message.index]) return;
      if (message.type === 'view' && Number.isFinite(message.x) && Number.isFinite(message.zoom)) onView?.({ x: message.x, zoom: message.zoom });
      if (message.type === 'focus') { reportedSelection.current = message.index; onSelect(message.index); }
      if (message.type === 'open') onOpen(message.index);
      if (message.type === 'vehicle' && cars.some(car => car.index === message.index && car.id === message.vehicleId)) onVehicle?.(message.vehicleId);
    } catch { onError(); }
  }} />{carFailed ? <Pressable accessibilityRole="button" onPress={retryCars} style={{ position: 'absolute', top: 8, left: 12, right: 12, padding: 12, borderRadius: 8, backgroundColor: '#fff' }}><Text style={{ textAlign: 'center', color: '#20262D' }}>Araç yüklenemedi · Tekrar dene</Text></Pressable> : null}</View>;
}
