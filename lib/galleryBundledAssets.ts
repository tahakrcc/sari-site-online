import { Asset } from 'expo-asset';
import { readableBundledAssetUri } from './readableBundledAsset';

// Static requires ensure Metro includes every immutable building dependency.
const bundled: Record<string, number> = {
  '797c2e9ded526e8534228de2335ac275355b3acd340a7d1d9689fbab9b962745': require('../assets/gallery-building/ground-797c2e9ded526e85.gltf'),
  '18fecc1838717f073558a284a167cfa1a4c7cbaa7badc2e2477246eb2f91b8dc': require('../assets/gallery-building/upper-18fecc1838717f07.gltf'),
  '882690dd5ea47f739925a10eb5238ad6b29fa83c74ae4b4d4290a7fe352e94ac': require('../assets/gallery-building/roof-882690dd5ea47f73.gltf'),
  '3ec31855dad63f60147dd7b268635800d9a3d21ecf8861e23a3911b59d094a81': require('../assets/gallery-building/resources/3ec31855dad63f60147dd7b268635800d9a3d21ecf8861e23a3911b59d094a81.webp'),
  '554ca7b14fa339c1e76a3b24fc0c34c7464e695d081650536fc5ddf928670a70': require('../assets/gallery-building/resources/554ca7b14fa339c1e76a3b24fc0c34c7464e695d081650536fc5ddf928670a70.webp'),
  'a98a1107e03f596a3d702fe533db76afbe4f4c262fc6120aa9c611751c2ea153': require('../assets/gallery-building/resources/a98a1107e03f596a3d702fe533db76afbe4f4c262fc6120aa9c611751c2ea153.webp'),
  '759c35e22bbf08597c8e9d930ea70fafc19359698d70dd49c6040a4f257b5200': require('../assets/gallery-building/resources/759c35e22bbf08597c8e9d930ea70fafc19359698d70dd49c6040a4f257b5200.webp'),
  'b334982d1881c3ef707dc067d546099c4822d36089a255956fe2d68159e8ef04': require('../assets/gallery-building/resources/b334982d1881c3ef707dc067d546099c4822d36089a255956fe2d68159e8ef04.webp'),
  '5ddf49a5f004fc320beed5743bda058636e18390663739f6c6783f4f240eb4c5': require('../assets/gallery-building/resources/5ddf49a5f004fc320beed5743bda058636e18390663739f6c6783f4f240eb4c5.webp'),
  '54bfd7c36fd4ec1d80a7e3b4c5d0e2a1c08edbe313fff062a97f8472243efbba': require('../assets/gallery-building/resources/54bfd7c36fd4ec1d80a7e3b4c5d0e2a1c08edbe313fff062a97f8472243efbba.webp'),
  '016e84b037023b3d053612811f222d89a709fa336f69d4e76c5fc17d69c38447': require('../assets/gallery-building/resources/016e84b037023b3d053612811f222d89a709fa336f69d4e76c5fc17d69c38447.webp'),
  '32950b1bb71e8b1d3651afa452e7fb8edc399a4081f667b386d2136e9038b320': require('../assets/gallery-building/resources/32950b1bb71e8b1d3651afa452e7fb8edc399a4081f667b386d2136e9038b320.webp'),
  '6a89def816005d17fde092825d51fe7495a61d145bea757e313eea43ff5f3de4': require('../assets/gallery-building/resources/6a89def816005d17fde092825d51fe7495a61d145bea757e313eea43ff5f3de4.webp'),
  'a606f6395c50a220ccf6a88c50dc2cad3d43bbbe446898626bd28dae87a19014': require('../assets/gallery-building/resources/a606f6395c50a220ccf6a88c50dc2cad3d43bbbe446898626bd28dae87a19014.bin'),
  'c1724ccfb8668b7586841ab200bdb80b12300468b25686db2187378ed31639ea': require('../assets/gallery-building/resources/c1724ccfb8668b7586841ab200bdb80b12300468b25686db2187378ed31639ea.bin'),
  'f4f297d4bdde22d06e79e832ba7ec23dea9096c959cba4fa2b709f0fd8198ac5': require('../assets/gallery-building/resources/f4f297d4bdde22d06e79e832ba7ec23dea9096c959cba4fa2b709f0fd8198ac5.bin'),
};
export async function bundledGalleryResource(sha256: string): Promise<string | null> {
  const moduleId = bundled[sha256];
  if (moduleId === undefined) return null;
  return readableBundledAssetUri(Asset.fromModule(moduleId));
}

