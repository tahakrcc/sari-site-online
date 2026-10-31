import { ConvexHttpClient } from 'convex/browser';
import { api } from '../convex/_generated/api.js';

const targetUrl = process.env.LOAD_TEST_CONVEX_URL;
const stages = (process.env.LOAD_TEST_STAGES ?? '25,50,100,250,500')
  .split(',')
  .map((value) => Number.parseInt(value.trim(), 10))
  .filter((value) => Number.isFinite(value) && value > 0);
const stageSeconds = Number.parseInt(process.env.LOAD_TEST_STAGE_SECONDS ?? '20', 10);
const thinkTimeMs = Number.parseInt(process.env.LOAD_TEST_THINK_TIME_MS ?? '150', 10);

if (!targetUrl) throw new Error('LOAD_TEST_CONVEX_URL gerekli. Test/preview deployment URL kullanın.');
if (targetUrl.includes('shocking-rabbit-956') && process.env.ALLOW_PROD_LOAD_TEST !== '1') {
  throw new Error('Production yük testi kilitli. Önce test/preview deployment kullanın.');
}
if (stages.length === 0 || stageSeconds < 5) throw new Error('Geçerli aşama ve en az 5 saniyelik süre gerekli.');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (values, ratio) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * ratio))];
};

const probeClient = new ConvexHttpClient(targetUrl);
const probePage = await probeClient.query(api.listings.listActivePaged, {
  paginationOpts: { cursor: null, numItems: 20 },
});
if (!probePage.page.length) throw new Error('Yük testi için en az bir aktif ilan gerekli.');
const probeListingId = probePage.page[0].id;
const nextPageCursor = probePage.isDone ? null : probePage.continueCursor;

const journeys = [
  ['activeCount', (client) => client.query(api.listings.activeCount, {})],
  ['promoted', (client) => client.query(api.listings.listActivePromoted, {})],
  ['recommended', (client, seed) => client.query(api.listings.listActiveRecommended, { seed })],
  ['firstPage', (client) => client.query(api.listings.listActivePaged, {
    paginationOpts: { cursor: null, numItems: 20 },
  })],
  ...(nextPageCursor ? [['nextPage', (client) => client.query(api.listings.listActivePaged, {
    paginationOpts: { cursor: nextPageCursor, numItems: 20 },
  })]] : []),
  ['listingDetail', (client) => client.query(api.listings.get, { gameId: probeListingId })],
  ['aggregations', (client) => client.query(api.listings.marketAggregationsPaged, {
    paginationOpts: { cursor: null, numItems: 100 },
  })],
  ['activity', (client) => client.query(api.activity.recent, {})],
];

async function runStage(concurrency) {
  const endsAt = Date.now() + stageSeconds * 1000;
  const samples = [];
  const errors = [];
  const counts = new Map();

  const worker = async (workerId) => {
    const client = new ConvexHttpClient(targetUrl);
    let iteration = 0;
    while (Date.now() < endsAt) {
      const [name, execute] = journeys[(workerId + iteration) % journeys.length];
      const startedAt = performance.now();
      try {
        await execute(client, (workerId * 100_003 + iteration) & 0x7fffffff);
        samples.push(performance.now() - startedAt);
        counts.set(name, (counts.get(name) ?? 0) + 1);
      } catch (error) {
        errors.push(error instanceof Error ? error.message : String(error));
      }
      iteration += 1;
      if (thinkTimeMs > 0) await sleep(thinkTimeMs);
    }
  };

  const startedAt = Date.now();
  await Promise.all(Array.from({ length: concurrency }, (_, index) => worker(index)));
  const elapsedSeconds = (Date.now() - startedAt) / 1000;
  const total = samples.length + errors.length;
  return {
    concurrency,
    elapsedSeconds: Number(elapsedSeconds.toFixed(2)),
    requests: total,
    requestsPerSecond: Number((total / elapsedSeconds).toFixed(1)),
    errorRatePercent: Number(((errors.length / Math.max(1, total)) * 100).toFixed(2)),
    p50Ms: Number(percentile(samples, 0.5).toFixed(1)),
    p95Ms: Number(percentile(samples, 0.95).toFixed(1)),
    p99Ms: Number(percentile(samples, 0.99).toFixed(1)),
    maxMs: Number(Math.max(0, ...samples).toFixed(1)),
    callsByJourney: Object.fromEntries([...counts.entries()].sort()),
    firstError: errors[0],
  };
}

const results = [];
for (const concurrency of stages) {
  const result = await runStage(concurrency);
  results.push(result);
  console.log(JSON.stringify(result));
  if (result.errorRatePercent > 0.5 || result.p95Ms > 250) break;
  await sleep(1000);
}

const failed = results.some((result) => result.errorRatePercent > 0.5 || result.p95Ms > 250);
console.log(JSON.stringify({ passed: !failed, criteria: { maxErrorRatePercent: 0.5, maxP95Ms: 250 }, results }, null, 2));
if (failed) process.exitCode = 1;
