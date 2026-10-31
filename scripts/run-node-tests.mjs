import { spawnSync } from 'node:child_process';
import { root, testInventory, isNodeTest } from './test-inventory.mjs';

const files = testInventory().filter(isNodeTest);
if (!files.length) throw new Error('No Node test files discovered.');
const result = spawnSync(process.execPath, ['--test', ...files], { cwd: root, stdio: 'inherit' });
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
