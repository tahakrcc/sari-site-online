import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const root = new URL('../', import.meta.url);
const patches = JSON.parse(readFileSync(new URL('patches/security-dependencies.json', root), 'utf8'));
const hash = text => createHash('sha256').update(text).digest('hex');
// Preflight every file before writing; unknown upstream code must be reviewed.
const edits = patches.map(patch => {
  const path = fileURLToPath(new URL(`node_modules/${patch.path}`, root));
  const source = readFileSync(path, 'utf8');
  if (hash(source) === patch.after) return null;
  if (hash(source) !== patch.before) throw new Error(`Security patch needs review: ${patch.path}`);
  const next = source.replace(patch.old, () => patch.new);
  if (hash(next) !== patch.after) throw new Error(`Security patch mismatch: ${patch.path}`);
  return { path, next };
});
for (const edit of edits) if (edit) writeFileSync(edit.path, edit.next);
console.log('Dependency security guards verified.');
