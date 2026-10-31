// Expo Metro yapılandırması — 3D model dosyalarını (glb/gltf) asset olarak tanıt.
// https://docs.expo.dev/versions/v57.0.0/config/metro/
const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);

// react-three/drei useGLTF bu uzantıları asset olarak çözebilsin.
config.resolver.assetExts.push('glb', 'gltf', 'bin');

module.exports = config;
