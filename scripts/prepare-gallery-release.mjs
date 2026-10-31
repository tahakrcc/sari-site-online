import { readFile, mkdir, copyFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const hash = data => createHash('sha256').update(data).digest('hex');
export async function prepareGalleryRelease(source, output) {
  const manifestBytes = await readFile(path.join(source, 'manifest.json'));
  const manifest = JSON.parse(manifestBytes);
  const version = `v2-${hash(manifestBytes).slice(0, 16)}`;
  const prefix = `gallery-building/${version}`;
  const files = [...manifest.assets.map(a => ({ file: a.file, bytes: a.bytes, sha256: a.sha256 })), ...Object.entries(manifest.resources).map(([file, value]) => ({ file, ...value }))];
  const allowed = new Set(files.map(f => f.file));
  // Validate the entire package before creating the upload directory.
  for (const file of files) {
    if (path.isAbsolute(file.file) || file.file.split('/').some(p => p === '..' || p === '.')) throw new Error('Unsafe package path');
    const data = await readFile(path.join(source, file.file));
    if (data.length !== file.bytes || hash(data) !== file.sha256) throw new Error(`Checksum mismatch: ${file.file}`);
    if (file.bytes > 8 * 1024 * 1024) throw new Error(`Resource too large: ${file.file}`);
    if (file.file.endsWith('.gltf')) {
      const gltf = JSON.parse(data);
      for (const part of [...(gltf.buffers ?? []), ...(gltf.images ?? [])]) {
        if (part.uri && !allowed.has(part.uri)) throw new Error(`Unlisted dependency: ${part.uri}`);
      }
    }
  }
  const releaseDir = path.join(output, prefix);
  for (const file of [...files, { file: 'manifest.json' }]) {
    const target = path.join(releaseDir, file.file);
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(path.join(source, file.file), target);
  }
  const plan = { bucket: 'sariaraba-models', prefix, baseUrl: `https://models.sariaraba.com.tr/${prefix}/`, totalBytes: files.reduce((sum, file) => sum + file.bytes, 0), files: [...files, { file: 'manifest.json', bytes: manifestBytes.length, sha256: hash(manifestBytes) }].map(file => ({ ...file, key: `${prefix}/${file.file}`, contentType: file.file.endsWith('.webp') ? 'image/webp' : file.file.endsWith('.gltf') ? 'model/gltf+json' : file.file.endsWith('.json') ? 'application/json' : 'application/octet-stream' })) };
  await writeFile(path.join(output, 'upload-plan.json'), JSON.stringify(plan, null, 2));
  return plan;
}
export async function verifyGalleryRelease(plan, fetchResource = fetch) {
  const results = [];
  for (const file of plan.files) {
    const response = await fetchResource(new URL(file.file, plan.baseUrl));
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${file.key}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length !== file.bytes || hash(bytes) !== file.sha256) throw new Error(`Remote checksum mismatch: ${file.key}`);
    results.push({ key: file.key, bytes: bytes.length, sha256: hash(bytes) });
  }
  return results;
}
if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const output = 'artifacts/gallery-release-2026-10-11';
  const plan = await prepareGalleryRelease('models-dist/gallery-building/v2', output);
  if (process.argv.includes('--verify-remote')) {
    const results = await verifyGalleryRelease(plan);
    await writeFile(path.join(output, 'verified-downloads.json'), JSON.stringify(results, null, 2));
  }
  console.log(JSON.stringify({ prefix: plan.prefix, files: plan.files.length, bytes: plan.totalBytes, baseUrl: plan.baseUrl, remoteVerified: process.argv.includes('--verify-remote') }));
}
