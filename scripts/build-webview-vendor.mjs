import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const modelViewerPath = resolve(root, 'site/assets/model-viewer.min.js');
const outputPath = resolve(root, 'components/3d/generated/webViewVendorScripts.ts');

const galleryBundle = await build({
  stdin: {
    contents: `
      import * as THREE from 'three';
      import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
      import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
      import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
      globalThis.__SA_THREE__ = THREE;
      globalThis.__SA_GLTFLoader__ = GLTFLoader;
      globalThis.__SA_OrbitControls__ = OrbitControls;
      globalThis.__SA_RoomEnvironment__ = RoomEnvironment;
    `,
    resolveDir: root,
    sourcefile: 'gallery-engine-entry.js',
  },
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['safari16.4', 'chrome120'],
  legalComments: 'inline',
});

const modelViewerSource = (await readFile(modelViewerPath, 'utf8'))
  .replace(/^\/\/# sourceMappingURL=.*$/gmu, '')
  .replaceAll('</script', '<\\/script');
const gallerySource = new TextDecoder().decode(galleryBundle.outputFiles[0].contents)
  .replaceAll('</script', '<\\/script');
const digest = (value) => createHash('sha256').update(value).digest('hex');

await writeFile(outputPath, `// Otomatik üretildi: scripts/build-webview-vendor.mjs\n`
  + `// model-viewer SHA-256: ${digest(modelViewerSource)}\n`
  + `// gallery engine SHA-256: ${digest(gallerySource)}\n`
  + `export const MODEL_VIEWER_SCRIPT = ${JSON.stringify(modelViewerSource)};\n`
  + `export const GALLERY_ENGINE_SCRIPT = ${JSON.stringify(gallerySource)};\n`);
