import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const entry = resolve(root, 'components/3d/galleryPhotoStudioScene.ts');
const output = resolve(root, 'components/3d/generated/photoStudioSceneScript.ts');
const source = await readFile(entry, 'utf8');
const bundle = await build({
  stdin: {
    contents: `${source}\nglobalThis.__SA_CREATE_GALLERY_PHOTO_STUDIO__ = createGalleryPhotoStudio;`,
    resolveDir: root,
    sourcefile: entry,
    loader: 'ts',
  },
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  platform: 'browser',
  target: ['safari16.4', 'chrome120'],
});
const script = new TextDecoder().decode(bundle.outputFiles[0].contents).replaceAll('</script', '<\\/script');
await writeFile(output, `// Otomatik üretildi: scripts/build-photo-studio-scene.mjs\nexport const PHOTO_STUDIO_SCENE_SCRIPT = ${JSON.stringify(script)};\n`);
