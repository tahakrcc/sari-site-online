import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const dist = new URL('../dist/', import.meta.url);
const manifest = JSON.parse(readFileSync(new URL('.vite/manifest.json', dist), 'utf8'));
const visited = new Set();
let bytes = 0;
let gzipBytes = 0;
function visit(key) {
  if (visited.has(key)) return;
  visited.add(key);
  const chunk = manifest[key];
  if (!chunk) throw new Error(`Missing build chunk: ${key}`);
  if (key.startsWith('src/pages/') || /model-viewer/.test(key)) {
    throw new Error(`Deferred page or 3D viewer entered the startup bundle: ${key}`);
  }
  if (chunk.file.endsWith('.js')) {
    const data = readFileSync(new URL(chunk.file, dist));
    bytes += data.length;
    gzipBytes += gzipSync(data).length;
  }
  for (const dependency of chunk.imports ?? []) visit(dependency);
}
visit('index.html');
if (bytes > 360_000 || gzipBytes > 115_000) {
  throw new Error(`Admin startup budget exceeded: ${bytes} bytes, ${gzipBytes} gzip bytes`);
}
console.log(`Admin startup bundle: ${bytes} bytes, ${gzipBytes} gzip bytes (budget 360000 / 115000).`);
