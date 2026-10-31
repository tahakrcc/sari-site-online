import { spawnSync } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { assertProductionBackfillTarget } from './release-backfill-gate.mjs';

const target = process.argv[2];
const verifyOnly = process.argv.includes('--verify-only');
const rerun = process.argv.includes('--rerun');
const options = process.argv.slice(3);
if (!['--local', '--dev', '--prod'].includes(target)
  || options.some((arg) => !['--verify-only', '--rerun'].includes(arg))
  || new Set(options).size !== options.length
  || (verifyOnly && rerun)) {
  console.error('Kullanım: node scripts/run-release-backfills.mjs --local|--dev|--prod [--verify-only|--rerun]');
  process.exit(2);
}

const deploymentArgs = target === '--prod' ? ['--prod'] : ['--deployment', target.slice(2)];
function convexRun(functionName) {
  // Kodun önceden hedef deployment'a yayımlanmış olması gerekir. --push yoktur.
  const result = spawnSync('npx', [
    'convex', 'run', ...deploymentArgs, '--typecheck', 'disable', '--codegen', 'disable',
    functionName, '{}',
  ], { encoding: 'utf8', timeout: 120_000 });
  if (result.error || result.status !== 0) {
    throw new Error(`${functionName}: ${result.error?.message ?? result.stderr?.trim() ?? `exit ${result.status}`}`);
  }
  try {
    return JSON.parse(result.stdout.trim());
  } catch {
    throw new Error(`${functionName}: Convex sonucu JSON olarak okunamadı: ${result.stdout.trim()}`);
  }
}

const statusRef = 'migrations/releaseBackfillStatus:status';
const jobs = [
  ['migrations/backfillListingSearchTokens:run', 'listingSearchReadyAt'],
  ['migrations/backfillVehicleSearchText:run', 'vehicleSearchReadyAt'],
  ['migrations/backfillPlayerDirectorySearch:run', 'directorySearchReadyAt'],
  ['migrations/backfillPlayerDirectorySearch:run', 'gallerySearchReadyAt'],
  ['migrations/backfillPlayerDirectoryCount:run', 'directoryCountReadyAt'],
  ['migrations/reconcileRefundedPromotions:run', 'refundedPromotionsReadyAt'],
  ['marketBrandAggregations:startBackfill', 'marketBrandAggregationsReadyAt'],
  ['migrations/backfillListingSellerBrandStats:run', 'sellerBrandStatsReadyAt'],
];

console.log(`Backfill hedefi: ${target === '--prod' ? 'PRODUCTION' : target.slice(2)}`);
let status = convexRun(statusRef);
if (target === '--prod') assertProductionBackfillTarget(status);
if (!verifyOnly) {
  for (const [functionName, marker] of jobs) {
    if (status[marker] && !rerun) {
      console.log(`${functionName}: daha önce tamamlanmış`);
      continue;
    }
    console.log(`${functionName}: başlatılıyor`);
    convexRun(functionName);
    // --rerun mevcut hazır işaretiyle başlar; mutation ilk sayfada işareti
    // sıfırladığı için beklemeye geçmeden önce durum yeniden okunmalıdır.
    status = convexRun(statusRef);
    const deadline = Date.now() + 15 * 60_000;
    while (!status[marker] && Date.now() < deadline) {
      await delay(3000);
      status = convexRun(statusRef);
    }
    if (!status[marker]) throw new Error(`${functionName}: 15 dakikada tamamlanmadı; job ve Convex logları incelenmeli.`);
    console.log(`${functionName}: tamamlandı`);
  }
}

status = convexRun(statusRef);
if (!status.allReady) {
  console.error('Backfill doğrulaması eksik:', JSON.stringify(status));
  process.exit(1);
}
console.log('Release backfill işleri hazır:', JSON.stringify(status));
