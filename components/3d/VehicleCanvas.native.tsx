import { forwardRef } from 'react';
import { View } from 'react-native';

// NATIVE STUB — three.js / @react-three yolunu MOBİL bundle'a hiç sokmamak için.
// Native ekranlar aracı WebView (model-viewer) ile gösterir ve bu bileşeni
// Platform.OS==='web' dışında RENDER ETMEZ; bu stub yalnız import'un native
// bundle'a three.js çekmesini engeller. Web'de gerçek VehicleCanvas.tsx kullanılır
// (Metro base .tsx'i web'de, bu .native.tsx'i native'de seçer; tsc base'i denetler).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const VehicleCanvas = forwardRef<View, any>(function VehicleCanvasNativeStub() {
  return null;
});
