import { beforeEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
const s = vi.hoisted(() => ({ platform: 'ios', ensure: vi.fn(), retain: vi.fn(), release: vi.fn() }));
vi.mock('react-native', () => ({ Platform: { get OS() { return s.platform; } } }));
vi.mock('expo-crypto', () => ({ CryptoDigestAlgorithm: { SHA256: 'SHA256' }, digestStringAsync: async (_: string, value: string) => createHash('sha256').update(value).digest('hex') }));
vi.mock('./vehicleModelCache', () => ({ ensureLocalModel: s.ensure, retainLocalModel: s.retain }));
import { acquireModelFile } from './modelFileSource';
beforeEach(() => { s.platform = 'ios'; s.release.mockReset(); s.retain.mockReset().mockReturnValue(s.release); s.ensure.mockReset().mockResolvedValue('file:///model'); });
it.each(['ios', 'android'])('shares the quiz and studio file identity on %s, isolates replacement assets', async platform => {
  s.platform = platform;
  const a = await acquireModelFile('https://example.com/api/storage/old?ext=.glb');
  const b = await acquireModelFile('https://example.com/api/storage/old');
  const c = await acquireModelFile('https://example.com/api/storage/new');
  expect(s.ensure.mock.calls[0][0]).toBe(s.ensure.mock.calls[1][0]);
  expect(s.ensure.mock.calls[0][0]).not.toBe(s.ensure.mock.calls[2][0]);
  expect(a.uri).toBe('file:///model'); a.release(); b.release(); c.release();
  expect(s.release).toHaveBeenCalledTimes(3);
});
it('releases a reader after failed download', async () => {
  s.ensure.mockRejectedValue(new Error('offline'));
  await expect(acquireModelFile('https://example.com/model')).rejects.toThrow('offline');
  expect(s.release).toHaveBeenCalledOnce();
});
it('leaves web and bundled local sources unchanged', async () => {
  expect((await acquireModelFile('file:///bundle/model.glb')).uri).toBe('file:///bundle/model.glb');
  s.platform = 'web'; expect((await acquireModelFile('https://example.com/model')).uri).toBe('https://example.com/model');
  expect(s.ensure).not.toHaveBeenCalled();
});
