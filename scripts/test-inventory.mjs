import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../', import.meta.url));

// Include new, uncommitted tests as well as tracked tests. Ignore deleted files.
export function testInventory() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root, encoding: 'utf8',
  });
  return [...new Set(files.split('\0'))]
    .filter(file => /\.(test|spec)\.[cm]?[jt]sx?$/.test(file) && existsSync(new URL(`../${file}`, import.meta.url)))
    .sort();
}

export const isNodeTest = file => /^(scripts|artifacts)\/.*\.test\.(mjs|cjs)$/.test(file);
