import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const path=(value:string)=>fileURLToPath(new URL(value,import.meta.url));
export default defineConfig({root:path('../../'),cacheDir:'node_modules/.vite-brokerage-mobile-test',define:{'process.env.EXPO_PUBLIC_BROKERAGE_ENABLED':'"false"'},
 esbuild:{jsx:'automatic'},resolve:{alias:[
  {find:'convex/react',replacement:path('./mobile-controls-mock.ts')},
  {find:'expo-crypto',replacement:path('./mobile-controls-mock.ts')},
  {find:'@/components/ui/LocalizedText',replacement:path('./mobile-controls-mock.ts')},
  {find:'@/data/mock',replacement:path('./mobile-controls-mock.ts')},
  {find:/^react-native$/,replacement:'react-native-web'},
  {find:'@',replacement:path('../../')},
 ]},server:{host:'127.0.0.1',port:5205,strictPort:true},optimizeDeps:{entries:['docs/simsarlik-preview/mobile-controls-test.html']},
});
