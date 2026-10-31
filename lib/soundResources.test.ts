import { expect, it, vi } from 'vitest';
import { createSoundEffects } from './soundResources';
function setup(preloadWheel = vi.fn(async () => {})) {
  const players: { seekTo: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn> }[] = [];
  const deps = {
    preloadWheel, clearWheel: vi.fn(async () => {}),
    create: vi.fn(() => {
      const player = { seekTo: vi.fn(async () => {}), play: vi.fn(), remove: vi.fn() };
      players.push(player); return player;
    }),
  };
  return { effects: createSoundEffects(deps), deps, players };
}
it('keeps repeated playback bounded and releases native players and preload', async () => {
  const { effects, deps, players } = setup();
  effects.setActive(true); await effects.prepareWheel();
  for (let i = 0; i < 1000; i++) { effects.success(); effects.wheelWin(); }
  await Promise.resolve();
  expect(deps.create).toHaveBeenCalledTimes(2);
  await effects.release();
  expect(players.every(player => player.remove.mock.calls.length === 1)).toBe(true);
  expect(deps.clearWheel).toHaveBeenCalledOnce();
  effects.success(); effects.wheelWin();
  expect(deps.create).toHaveBeenCalledTimes(2);
  effects.setActive(true); await effects.prepareWheel(); effects.success();
  expect(deps.create).toHaveBeenCalledTimes(4);
  await effects.release();
});
it('late preload cannot recreate players after backgrounding', async () => {
  let finish!: () => void;
  const { effects, deps } = setup(vi.fn(() => new Promise<void>(resolve => { finish = resolve; })));
  effects.setActive(true); const ready = effects.prepareWheel();
  await Promise.resolve();
  const released = effects.release(); finish();
  await Promise.all([ready, released]);
  expect(deps.create).not.toHaveBeenCalled();
  expect(deps.clearWheel).toHaveBeenCalledOnce();
});
it('foreground preload waits for old cleanup instead of losing the new source', async () => {
  let finish!: () => void;
  const preload = vi.fn().mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; })).mockResolvedValue(undefined);
  const { effects, deps } = setup(preload);
  effects.setActive(true); await Promise.resolve();
  const old = effects.release(); effects.setActive(true);
  const fresh = effects.prepareWheel(); finish();
  await Promise.all([old, fresh]);
  expect(deps.create).toHaveBeenCalledExactlyOnceWith('wheel');
  expect(deps.clearWheel.mock.invocationCallOrder[0]).toBeLessThan(deps.preloadWheel.mock.invocationCallOrder[1]);
  await effects.release();
});
it('does not play after a delayed seek completes on a released player', async () => {
  const { effects, players } = setup();
  effects.setActive(true); await effects.prepareWheel();
  let finish!: () => void;
  players[0].seekTo.mockImplementation(() => new Promise<void>(resolve => { finish = resolve; }));
  effects.wheelWin(); const released = effects.release(); finish();
  await released;
  expect(players[0].play).not.toHaveBeenCalled();
});
it('audio preload failure does not reject or block a later retry', async () => {
  const preload = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const { effects, deps } = setup(preload);
  effects.setActive(true); await expect(effects.prepareWheel()).resolves.toBeUndefined();
  await effects.prepareWheel();
  expect(deps.create).toHaveBeenCalledOnce();
  await effects.release();
});
