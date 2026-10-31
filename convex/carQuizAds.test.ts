import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { canAskModel, quizCatalog } from '../shared/carQuizQuestions';
import type { Id } from './_generated/dataModel';

afterEach(() => vi.useRealTimers());
async function player(t: TestConvex<typeof schema>, name: string, level = 10) {
  const userId = await t.run((ctx) => ctx.db.insert('users', { email: `${name}@example.com` }));
  const playerId = await t.run((ctx) => ctx.db.insert('players', {
    userId, role: 'player' as const, displayName: name, username: name, avatarInitials: name.slice(0, 2),
    city: 'İstanbul', balance: 1_000_000, xp: level >= 10 ? 2_700 : 0, level, levelTitle: 'Oyuncu', reputationRating: 5,
    reputationReviewCount: 0, purchaseCount: 0, saleCount: 0, successfulSaleCount: 0,
    totalTradeVolume: 0, totalProfit: 0, followerCount: 0, followingPlayerIds: [], achievements: [],
    profileFrame: 'standard', unlockedProfileFrames: ['standard'], showcaseVehicleIds: [], createdAt: Date.now(),
  }));
  return { playerId, client: t.withIdentity({ subject: userId }) };
}


function clock() { vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-10T10:00:00Z')); }
const eligible = quizCatalog.filter(model => canAskModel(model));
const remaining = quizCatalog.filter(model => !eligible.includes(model));
const selected = [...eligible.slice(0, 6), ...remaining.slice(0, 9)];
const slugs = [6, 7, 8, 0, 1, 9, 10, 11, 2, 3, 12, 13, 14, 4, 5].map(index => selected[index].slug);
async function pack(t: TestConvex<typeof schema>, dayKey = '2026-10-10') {
  for (const slug of slugs) await t.run(async ctx => {
    const exists = await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', slug)).unique();
    if (!exists) {
      const storageId = await ctx.storage.store(new Blob([`test-only-model-${slug}`]));
      await ctx.db.insert('vehicleModels', { slug, storageId, updatedAt: Date.now() });
    }
  });
  return t.mutation(internal.carQuiz.publishPack, { dayKey, slugs });
}
async function correct(t: TestConvex<typeof schema>, sessionId: Id<'carQuizSessions'>, questionIndex: number) {
  return t.run(async ctx => (await ctx.db.get(sessionId))!.questions[questionIndex].correctOption);
}


async function finish(t: TestConvex<typeof schema>, client: ReturnType<TestConvex<typeof schema>['withIdentity']>) {
  const run = await client.mutation(api.carQuiz.start, {});
  for (let index = 0; index < 5; index++) await client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: index, optionIndex: await correct(t, run.sessionId, index) });
  return run;
}

describe('quiz verified ad rights', () => {
  it('requires completion, reserves one pending intent and unlocks only two additional runs', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'ad-limit'); await pack(t);
    await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow('ücretsiz');
    await p.client.mutation(api.carQuiz.start, {});
    await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow('devam eden');
    await finish(t, p.client);
    for (let i = 0; i < 2; i++) {
      vi.setSystemTime(Date.now() + 61_000);
      const intents = await Promise.all([p.client.mutation(api.carQuizAds.createIntent, {}), p.client.mutation(api.carQuizAds.createIntent, {})]);
      expect(intents[0].nonce).toMatch(/^quiz-[0-9a-f-]+$/);
      expect(intents[0].nonce).toBe(intents[1].nonce);
      expect(intents.filter(intent => intent.resumed)).toHaveLength(1);
      expect(await p.client.query(api.carQuiz.status, { now: Date.now() })).toMatchObject({ pendingAdNonce: intents[0].nonce });
      const args = { ...intents[0], providerTransactionId: `quiz-tx-${i}`, callbackTimestamp: Date.now() };
      const { expiresAt: _, resumed: _resumed, ...grantArgs } = args;
      const outcomes = await Promise.all([t.mutation(internal.carQuizAds.grant, grantArgs), t.mutation(internal.carQuizAds.grant, grantArgs)]);
      expect(outcomes.filter(result => result.duplicate)).toHaveLength(1);
      expect(await p.client.query(api.carQuizAds.intentStatus, { nonce: intents[0].nonce })).toMatchObject({ state: 'completed' });
      await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow();
      await finish(t, p.client);
    }
    vi.setSystemTime(Date.now() + 61_000);
    await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow('iki reklam');
    await expect(p.client.mutation(api.carQuiz.start, {})).rejects.toThrow();
    expect(await p.client.query(api.carQuiz.status, { now: Date.now() })).toMatchObject({ runsStarted: 3, unlockedRuns: 3 });
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_042_000 });
    expect(await t.run(ctx => ctx.db.query('adRewardTransactions').collect())).toHaveLength(0);
  });

  it('rejects cancellation, stale timestamps, foreign accounts and suspended players', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'guards'); const other = await player(t, 'intruder'); await pack(t); await finish(t, p.client);
    const intent = await p.client.mutation(api.carQuizAds.createIntent, {});
    const args = { nonce: intent.nonce, accountToken: intent.accountToken, providerTransactionId: 'bad', callbackTimestamp: Date.now() };
    await expect(other.client.query(api.carQuizAds.intentStatus, { nonce: intent.nonce })).rejects.toThrow();
    await other.client.mutation(api.carQuizAds.cancelIntent, { nonce: intent.nonce });
    await expect(t.mutation(internal.carQuizAds.grant, { ...args, accountToken: 'foreign' })).rejects.toThrow('hesabı');
    await expect(t.mutation(internal.carQuizAds.grant, { ...args, callbackTimestamp: Date.now() - 60_000 })).rejects.toThrow('süresi');
    await t.run(ctx => ctx.db.patch(p.playerId, { banPermanent: true }));
    await expect(t.mutation(internal.carQuizAds.grant, args)).rejects.toThrow('askıda');
    await t.run(ctx => ctx.db.patch(p.playerId, { banPermanent: false }));
    await p.client.mutation(api.carQuizAds.cancelIntent, { nonce: intent.nonce });
    await expect(t.mutation(internal.carQuizAds.grant, args)).rejects.toThrow('süresi');
    expect(await p.client.query(api.carQuiz.status, { now: Date.now() })).toMatchObject({ unlockedRuns: 1 });
  });

  it('credits a late midnight callback to yesterday and allows that run during grace', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'late'); await pack(t); await pack(t, '2026-10-11');
    vi.setSystemTime(new Date('2026-10-10T20:59:30Z')); await finish(t, p.client);
    const intent = await p.client.mutation(api.carQuizAds.createIntent, {});
    vi.setSystemTime(new Date('2026-10-10T21:02:00Z'));
    await t.mutation(internal.carQuizAds.grant, { nonce: intent.nonce, accountToken: intent.accountToken, providerTransactionId: 'late', callbackTimestamp: Date.parse('2026-10-10T21:00:10Z') });
    expect(await p.client.query(api.carQuiz.status, { now: Date.now() })).toMatchObject({ dayKey: '2026-10-10', unlockedRuns: 2 });
    expect(await finish(t, p.client)).toMatchObject({ dayKey: '2026-10-10', run: 2 });
    expect(await p.client.mutation(api.carQuiz.start, {})).toMatchObject({ dayKey: '2026-10-11', run: 1 });
  });

  it('prepares today and tomorrow once from available catalog assets, and stays unavailable with no models', async () => {
    clock(); const t = convexTest(schema, modules);
    expect(await t.mutation(internal.carQuiz.prepareDailyPacks, {})).toBe(0);
    await pack(t);
    expect(await t.mutation(internal.carQuiz.prepareDailyPacks, {})).toBe(1);
    expect(await t.mutation(internal.carQuiz.prepareDailyPacks, {})).toBe(0);
    const packs = await t.run(ctx => ctx.db.query('carQuizPacks').collect());
    expect(packs).toHaveLength(2);
    expect(new Set(packs[1].questions.map(question => question.slug)).size).toBe(15);
  });
  it('does not ask for an ad when the extra run has a missing 3D asset', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'no-extra-model'); const packId = await pack(t); await finish(t, p.client);
    await t.run(async ctx => { const row = (await ctx.db.get(packId))!; await ctx.storage.delete(row.questions[5].storageId); });
    await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow('hazır değil');
    expect(await t.run(ctx => ctx.db.query('carQuizAdIntents').collect())).toHaveLength(0);
  });

});
it('grants a local sample-ad run once, enforces owner and refuses cloud calls', async () => {
  clock(); const t = convexTest(schema, modules); const p = await player(t, 'local'); const other = await player(t, 'other-local');
  await pack(t); await finish(t, p.client); const intent = await p.client.mutation(api.carQuizAds.createIntent, {});
  const old = process.env.CONVEX_CLOUD_URL;
  try {
    process.env.CONVEX_CLOUD_URL = 'https://prod.convex.cloud';
    await expect(p.client.mutation(api.ads.completeLocalTestReward, { nonce: intent.nonce })).rejects.toThrow('yalnızca yerel');
    process.env.CONVEX_CLOUD_URL = 'http://127.0.0.1:3210';
    await expect(other.client.mutation(api.ads.completeLocalTestReward, { nonce: intent.nonce })).rejects.toThrow('bulunamadı');
    expect((await p.client.mutation(api.ads.completeLocalTestReward, { nonce: intent.nonce })).duplicate).toBe(false);
    expect((await p.client.mutation(api.ads.completeLocalTestReward, { nonce: intent.nonce })).duplicate).toBe(true);
    expect((await p.client.query(api.carQuiz.status, { now: Date.now() })).unlockedRuns).toBe(2);
    await finish(t, p.client);
    const last = await p.client.mutation(api.carQuizAds.createIntent, {});
    await p.client.mutation(api.ads.completeLocalTestReward, { nonce: last.nonce });
    await finish(t, p.client);
    await expect(p.client.mutation(api.carQuizAds.createIntent, {})).rejects.toThrow('iki reklam');
  } finally { if (old === undefined) delete process.env.CONVEX_CLOUD_URL; else process.env.CONVEX_CLOUD_URL = old; }
});
