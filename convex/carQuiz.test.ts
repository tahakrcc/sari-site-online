import { canAskModel, quizCatalog } from '../shared/carQuizQuestions';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { convexTest, type TestConvex } from 'convex-test';
import schema from './schema';
import { api, internal } from './_generated/api';
import { modules } from './test.setup';
import { carQuizDay } from '../shared/carQuiz';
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

describe('car quiz sessions and rewards', () => {
  it('keeps an active quiz on its original file after a model replacement', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'old-model'); await pack(t);
    const run = await p.client.mutation(api.carQuiz.start, {});
    const stored = await t.run(ctx => ctx.db.get(run.sessionId));
    const question = stored!.questions[0];
    const replacement = await t.run(ctx => ctx.storage.store(new Blob(['replacement'])));
    await t.mutation(internal.vehicleModels.register, { slug: question.slug, storageId: replacement });
    const resumed = await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: Date.now() });
    expect(resumed.question?.modelUrl).toBe(run.question?.modelUrl);
    expect(await t.run(ctx => ctx.storage.getUrl(question.storageId))).toBeTruthy();
    await expect(p.client.mutation(api.carQuiz.answer, {
      sessionId: run.sessionId, questionIndex: 0, optionIndex: question.correctOption,
    })).resolves.toMatchObject({ correct: true });
  });
  it('starts one free five-question run without a car and exposes only the current question', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'quiz', 1); await pack(t);
    const run = await p.client.mutation(api.carQuiz.start, {});
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 0, optionIndex: 3 })).rejects.toThrow('geçersiz');
    expect(run.question?.options).toHaveLength(3);
    expect(new Set(run.question?.options).size).toBe(3);
    expect(run.question?.modelUrl).toMatch(/^https?:/);
    expect(run).not.toHaveProperty('questions'); expect(run.question).not.toHaveProperty('correctOption'); expect(run.question).not.toHaveProperty('slug');
    expect((await t.run(ctx => ctx.db.get(run.sessionId)))!.questions).toHaveLength(5);
    expect(await p.client.mutation(api.carQuiz.start, {})).toEqual(run);
    const resumed = await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: Date.now() });
    expect(resumed).toEqual(run);
  });

  it('serializes simultaneous starts and repeated answers, crediting exactly once', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'duplicate'); await pack(t);
    const starts = await Promise.all(Array.from({ length: 4 }, () => p.client.mutation(api.carQuiz.start, {})));
    expect(new Set(starts.map(run => run.sessionId)).size).toBe(1);
    const sessionId = starts[0].sessionId;
    const optionIndex = await correct(t, sessionId, 0);
    const replies = await Promise.all(Array.from({ length: 4 }, () => p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0, optionIndex })));
    expect(replies.every(receipt => receipt.cash === 2000)).toBe(true);
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_002_000 });
    expect((await t.run(ctx => ctx.db.get(sessionId)))!.answers).toHaveLength(1);
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0, optionIndex: (optionIndex + 1) % 3 })).rejects.toThrow('zaten');
  });

  it('locks wrong answers, refuses future/invalid answers and rejects a second free run', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'limits'); await pack(t);
    await t.run(ctx => ctx.db.insert('battlePassSeasons', { key: 'quiz-bp-test', title: 'Test Sezonu', status: 'active',
      startsAt: Date.now() - 1000, endsAt: Date.now() + 86_400_000, updatedAt: Date.now(), updatedBy: p.playerId }));
    const { sessionId } = await p.client.mutation(api.carQuiz.start, {});
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 2, optionIndex: 0 })).rejects.toThrow('sıradaki');
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0.5, optionIndex: 4 })).rejects.toThrow('geçersiz');
    for (let i = 0; i < 5; i++) {
      const optionIndex = (await correct(t, sessionId, i) + 1) % 3;
      expect(await p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: i, optionIndex })).toMatchObject({ cash: 0, correct: false });
    }
    expect(await p.client.query(api.carQuiz.session, { sessionId, now: Date.now() })).toMatchObject({ status: 'completed', earnedCash: 0, question: null });
    expect(await p.client.query(api.battlePass.status, {})).toMatchObject({ xp: 40, quizCompletedToday: true });
    await expect(p.client.mutation(api.carQuiz.start, {})).rejects.toThrow('ücretsiz');
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_000_000 });
  });

  it('caps each run at 14000 and all future unlocked runs at three with disjoint questions', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'max'); await pack(t);
    const seen = new Set<string>();
    for (let run = 0; run < 3; run++) {
      const { sessionId } = await p.client.mutation(api.carQuiz.start, {});
      const row = (await t.run(ctx => ctx.db.get(sessionId)))!;
      expect(row.questions.reduce((sum, q) => sum + (q.rewardCash ?? row.rewardPerCorrect), 0)).toBeLessThanOrEqual(14000);
      row.questions.forEach(question => { expect(seen.has(question.slug)).toBe(false); seen.add(question.slug); });
      for (let i = 0; i < 5; i++) await p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: i, optionIndex: row.questions[i].correctOption });
      // Only a future trusted ad-verification path may unlock extra runs.
      await t.run(async ctx => {
        const day = (await ctx.db.query('carQuizDays').withIndex('by_playerId_and_dayKey', q => q.eq('playerId', p.playerId).eq('dayKey', '2026-10-10')).unique())!;
        await ctx.db.patch(day._id, { unlockedRuns: 99 });
      });
    }
    expect(seen.size).toBe(15);
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_042_000 });
    await expect(p.client.mutation(api.carQuiz.start, {})).rejects.toThrow();
  });

  it('does not spend a right for an unpublished or missing model pack', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'assets');
    await expect(p.client.mutation(api.carQuiz.start, {})).rejects.toThrow('hazır değil');
    const id = await pack(t);
    await t.run(async ctx => { const row = (await ctx.db.get(id))!; await ctx.storage.delete(row.questions[0].storageId); });
    await expect(p.client.mutation(api.carQuiz.start, {})).rejects.toThrow('3D');
    expect(await t.run(ctx => ctx.db.query('carQuizDays').collect())).toHaveLength(0);
    expect(await t.run(ctx => ctx.db.query('carQuizSessions').collect())).toHaveLength(0);
  });

  it('keeps a midnight-spanning run on its original day, expires it after grace and uses server time', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'midnight'); await pack(t); await pack(t, '2026-10-11');
    vi.setSystemTime(new Date('2026-10-10T20:59:00Z'));
    const run = await p.client.mutation(api.carQuiz.start, {});
    vi.setSystemTime(new Date('2026-10-10T21:01:00Z'));
    expect(carQuizDay(Date.now()).dayKey).toBe('2026-10-11');
    expect((await p.client.mutation(api.carQuiz.start, {})).sessionId).toBe(run.sessionId);
    const optionIndex = await correct(t, run.sessionId, 0);
    await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 0, optionIndex });
    vi.setSystemTime(new Date('2026-10-10T22:00:00Z'));
    await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: 0 });
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 1, optionIndex: 0 })).rejects.toThrow('sona erdi');
    expect(await p.client.mutation(api.carQuiz.start, {})).toMatchObject({ dayKey: '2026-10-11', run: 1 });
  });

  it('protects sessions from other accounts, unauthenticated callers and closed players', async () => {
    clock(); const t = convexTest(schema, modules); const owner = await player(t, 'owner'); const other = await player(t, 'other'); await pack(t);
    const { sessionId } = await owner.client.mutation(api.carQuiz.start, {});
    await expect(t.mutation(api.carQuiz.start, {})).rejects.toThrow();
    await expect(other.client.query(api.carQuiz.session, { sessionId, now: Date.now() })).rejects.toThrow('bulunamadı');
    await expect(other.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0, optionIndex: 0 })).rejects.toThrow('bulunamadı');
    await t.run(ctx => ctx.db.patch(owner.playerId, { accountStatus: 'deletion_pending' }));
    await expect(owner.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0, optionIndex: 0 })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.get(owner.playerId))).toMatchObject({ balance: 1_000_000 });
  });

  it('validates immutable packs and refuses duplicate/unknown models', async () => {
    clock(); const t = convexTest(schema, modules);
    await expect(t.mutation(internal.carQuiz.publishPack, { dayKey: '2026-02-31', slugs })).rejects.toThrow('Gün');
    await expect(t.mutation(internal.carQuiz.publishPack, { dayKey: '2026-10-10', slugs: Array(15).fill(slugs[0]) })).rejects.toThrow('15 farklı');
    await pack(t);
    await expect(t.mutation(internal.carQuiz.publishPack, { dayKey: '2026-10-10', slugs })).rejects.toThrow('zaten');
    await expect(t.mutation(internal.carQuiz.publishPack, { dayKey: '2026-10-11', slugs: ['unknown', ...slugs.slice(1)] })).rejects.toThrow('Katalog');
  });
  it('resumes an unanswered question after a model replacement without spending another right', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'replacement'); await pack(t);
    const run = await p.client.mutation(api.carQuiz.start, {});
    const question = (await t.run(ctx => ctx.db.get(run.sessionId)))!.questions[0];
    await t.run(ctx => ctx.storage.delete(question.storageId));
    expect((await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: Date.now() })).question?.modelUrl).toBeNull();
    await expect(p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 0, optionIndex: question.correctOption })).rejects.toThrow('3D');
    expect((await t.run(ctx => ctx.db.get(run.sessionId)))!.answers).toHaveLength(0);
    await t.run(async ctx => {
      const current = (await ctx.db.query('vehicleModels').withIndex('by_slug', q => q.eq('slug', question.slug)).unique())!;
      const storageId = await ctx.storage.store(new Blob(['replacement-test-model']));
      await ctx.db.patch(current._id, { storageId });
    });
    const resumed = await p.client.mutation(api.carQuiz.start, {});
    expect(resumed.sessionId).toBe(run.sessionId); expect(resumed.question?.modelUrl).not.toBeNull();
    expect(await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 0, optionIndex: question.correctOption })).toMatchObject({ cash: 2000 });
    expect(await p.client.query(api.carQuiz.status, { now: Date.now() })).toMatchObject({ runsStarted: 1, unlockedRuns: 1, activeSessionId: run.sessionId });
  });

  it('credits correct answers for a finite-balance admin and cleans old records', async () => {
    clock(); const t = convexTest(schema, modules); const p = await player(t, 'admin'); await pack(t);
    await t.run(ctx => ctx.db.patch(p.playerId, { role: 'admin' }));
    const { sessionId } = await p.client.mutation(api.carQuiz.start, {});
    expect(await p.client.mutation(api.carQuiz.answer, { sessionId, questionIndex: 0, optionIndex: await correct(t, sessionId, 0) })).toMatchObject({ correct: true, cash: 2000 });
    expect(await t.run(ctx => ctx.db.get(p.playerId))).toMatchObject({ balance: 1_002_000 });
    expect(await t.mutation(internal.carQuiz.cleanup, {})).toBe(0);
    vi.setSystemTime(new Date('2026-11-12T10:00:00Z'));
    expect(await t.mutation(internal.carQuiz.cleanup, {})).toBe(3);
    expect(await t.run(ctx => ctx.db.get(sessionId))).toBeNull();
  });

});

it('records owner quiz earnings without changing an unlimited balance or double paying', async () => {
  clock(); const t = convexTest(schema, modules); const p = await player(t, 'owner'); await pack(t);
  await t.run(ctx => ctx.db.patch(p.playerId, { role: 'owner', balance: Number.MAX_SAFE_INTEGER }));
  const { sessionId } = await p.client.mutation(api.carQuiz.start, {});
  const args = { sessionId, questionIndex: 0, optionIndex: await correct(t, sessionId, 0) };
  expect(await p.client.mutation(api.carQuiz.answer, args)).toMatchObject({ correct: true, cash: 2000 });
  await p.client.mutation(api.carQuiz.answer, args);
  expect((await p.client.query(api.carQuiz.session, { sessionId, now: Date.now() })).earnedCash).toBe(2000);
  expect((await t.run(ctx => ctx.db.get(p.playerId)))!.balance).toBe(Number.MAX_SAFE_INTEGER);
});

it('pays a hard answer once under concurrent retries and preserves legacy active rewards', async () => {
  clock(); const t = convexTest(schema, modules); const p = await player(t, 'hard'); await pack(t);
  const run = await p.client.mutation(api.carQuiz.start, {});
  const row = (await t.run(ctx => ctx.db.get(run.sessionId)))!;
  const hardIndex = row.questions.findIndex(q => q.kind === 'model');
  expect(hardIndex).toBeGreaterThanOrEqual(0);
  for (let i = 0; i < hardIndex; i++) await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: i, optionIndex: (row.questions[i].correctOption + 1) % 3 });
  const args = { sessionId: run.sessionId, questionIndex: hardIndex, optionIndex: row.questions[hardIndex].correctOption };
  const results = await Promise.all([p.client.mutation(api.carQuiz.answer, args), p.client.mutation(api.carQuiz.answer, args)]);
  expect(results.map(r => r.cash)).toEqual([4000, 4000]);
  expect((await t.run(ctx => ctx.db.get(p.playerId)))!.balance).toBe(1_004_000);
  const next = hardIndex + 1;
  await t.run(ctx => ctx.db.patch(run.sessionId, { questions: row.questions.map(({ kind, prompt, rewardCash, ...q }) => q) }));
  const resumed = await p.client.mutation(api.carQuiz.start, {});
  expect(resumed.question?.rewardCash).toBe(2000);
  expect(await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: next, optionIndex: row.questions[next].correctOption })).toMatchObject({ cash: 2000 });
});
it('repairs an unstarted legacy pack without changing the daily quota', async () => {
  clock(); const t = convexTest(schema, modules); const p = await player(t, 'legacy'); const id = await pack(t);
  await t.run(async ctx => {
    const pack = (await ctx.db.get(id))!;
    await ctx.db.patch(id, { questions: pack.questions.map(({ kind, prompt, rewardCash, ...q }) => ({ ...q, options: ['wrong category', 'another category', q.options[q.correctOption]], correctOption: 2 })) });
  });
  const run = await p.client.mutation(api.carQuiz.start, {});
  expect(run.question?.options).not.toContain('wrong category');
  expect(run.run).toBe(1);
  expect((await t.run(ctx => ctx.db.get(id)))!.questions.every(q => q.kind && q.rewardCash)).toBe(true);
});

it('allocates two hard questions to every prepared run when enough assets are available', async () => {
  clock(); const t = convexTest(schema, modules);
  const hard = quizCatalog.filter(model => canAskModel(model)).slice(0, 6);
  const selected = [...hard, ...quizCatalog.filter(model => !hard.includes(model)).slice(0, 9)];
  for (const model of selected) await t.run(async ctx => {
    const storageId = await ctx.storage.store(new Blob([model.slug]));
    await ctx.db.insert('vehicleModels', { slug: model.slug, storageId, updatedAt: Date.now() });
  });
  expect(await t.mutation(internal.carQuiz.prepareDailyPacks, {})).toBe(2);
  const packs = await t.run(ctx => ctx.db.query('carQuizPacks').collect());
  for (const pack of packs) {
    expect(pack.questions).toHaveLength(15);
    for (let i = 0; i < 15; i += 5) {
      const run = pack.questions.slice(i, i + 5);
      expect(run.filter(q => q.kind === 'model')).toHaveLength(2);
      expect(run.reduce((sum, q) => sum + q.rewardCash!, 0)).toBe(14000);
    }
  }
});

it('prefetch exposes only the next model URL, never answers or the rest of the pack', async () => {
  clock(); const t = convexTest(schema, modules); const p = await player(t, 'prefetch'); await pack(t);
  const run = await p.client.mutation(api.carQuiz.start, {});
  const expected = await t.run(async ctx => {
    const session = (await ctx.db.get(run.sessionId))!;
    return ctx.storage.getUrl(session.questions[1].storageId);
  });
  expect(run.nextModelUrl).toBe(expected); expect(run).not.toHaveProperty('nextQuestion');
  for (let index = 0; index < 4; index++) {
    await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: index, optionIndex: await correct(t, run.sessionId, index) });
  }
  const last = await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: Date.now() });
  expect(last.nextModelUrl).toBeNull();
  await p.client.mutation(api.carQuiz.answer, { sessionId: run.sessionId, questionIndex: 4, optionIndex: await correct(t, run.sessionId, 4) });
  expect((await p.client.query(api.carQuiz.session, { sessionId: run.sessionId, now: Date.now() })).nextModelUrl).toBeNull();
});
