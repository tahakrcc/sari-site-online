import type { GallerySceneProps } from './GalleryScene';

// NATIVE STUB — three.js/@react-three yolunu MOBİL bundle'a sokmamak için. Native ekran
// galeri hero'sunu WebViewGalleryViewer ile gösterir ve bu bileşeni RENDER ETMEZ
// (yalnızca Platform.OS==='web' dalında çağrılır); bu stub, import'un native bundle'a
// three çekmesini engeller. Metro base .tsx'i web'de, bu .native.tsx'i native'de seçer;
// tsc base'i denetler.
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function GalleryScene(_props: GallerySceneProps) {
  return null;
}
