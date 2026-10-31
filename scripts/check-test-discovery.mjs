import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { root, testInventory, isNodeTest } from './test-inventory.mjs';

const output = execFileSync(process.execPath, [
  resolve(root, 'node_modules/vitest/vitest.mjs'), 'list', '--filesOnly', '--json',
], { cwd: root, encoding: 'utf8' });
const discovered = new Set(JSON.parse(output).map(row => resolve(row.file)));
const inventory = testInventory();
const missing = inventory.filter(file => !isNodeTest(file) && !discovered.has(resolve(root, file)));
if (missing.length) {
  console.error(`Tests outside configured runners:\n${missing.map(file => `- ${file}`).join('\n')}`);
  process.exitCode = 1;
} else {
  console.log(`Test discovery verified: ${inventory.length} files (${inventory.filter(isNodeTest).length} Node tests).`);
}
