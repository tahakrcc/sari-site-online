import { spawnSync } from 'node:child_process';

const production = process.argv.includes('--prod');
const apply = process.argv.includes('--apply');
const deployment = production ? '--prod' : '--deployment=local';

function run(functionName, args) {
  const result = spawnSync('npx', ['convex', 'run', functionName, JSON.stringify(args), deployment], {
    encoding: 'utf8', maxBuffer: 10 * 1024 * 1024,
  });
  if (result.status !== 0) throw new Error(`${functionName}: ${result.stderr || result.stdout}`);
  return JSON.parse(result.stdout);
}

const gameIds = [];
let cursor = null;
do {
  const page = run('adminGarageMarketMove:garagePage', { cursor });
  gameIds.push(...page.gameIds);
  cursor = page.isDone ? null : page.continueCursor;
} while (cursor !== null);

console.log(`${production ? 'CANLI' : 'YEREL'} admin_tk garajı: ${gameIds.length} araç.`);
if (!apply) {
  console.log('Yalnızca önizleme yapıldı. Aktarım için --apply ekleyin.');
  process.exit(0);
}

const summary = { transferred: 0, already_transferred: 0, blocked: 0 };
for (const vehicleGameId of gameIds) {
  const result = run('adminGarageMarketMove:transferOne', { vehicleGameId });
  summary[result.result] += 1;
  if (result.result === 'blocked') console.error(`${vehicleGameId}: ${result.reason}`);
}
console.log(JSON.stringify(summary));
if (summary.blocked > 0) process.exitCode = 1;
