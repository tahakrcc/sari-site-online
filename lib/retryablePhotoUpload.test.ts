import { expect, it, vi } from 'vitest';
import { retryablePhotoUpload } from './retryablePhotoUpload';

const image = { uri: 'local-photo', contentType: 'image/jpeg' };
function setup() {
  const deps = {
    create: vi.fn(async () => ({ token: 'ticket', uploadUrl: 'url' })),
    state: vi.fn(async (): Promise<{ storageId?: string; verified: boolean; busy: boolean } | null> => ({ verified: false, busy: false })),
    transfer: vi.fn(async () => 'stored'),
    verify: vi.fn(async () => {}),
  };
  return { deps, upload: retryablePhotoUpload(deps) };
}
it('recovers a lost transfer response without uploading a second file', async () => {
  const { deps, upload } = setup();
  deps.transfer.mockRejectedValueOnce(new Error('lost response'));
  await expect(upload(image)).rejects.toThrow();
  deps.state.mockResolvedValue({ storageId: 'stored', verified: false, busy: false });
  expect(await upload(image)).toBe('stored');
  expect(deps.create).toHaveBeenCalledTimes(1);
  expect(deps.transfer).toHaveBeenCalledTimes(1);
  expect(deps.verify).toHaveBeenCalledWith('ticket', 'stored');
});
it('recovers a lost verification response and reuses the verified file', async () => {
  const { deps, upload } = setup();
  deps.verify.mockRejectedValueOnce(new Error('lost response'));
  await expect(upload(image)).rejects.toThrow();
  deps.state.mockResolvedValue({ storageId: 'stored', verified: true, busy: false });
  expect(await upload(image)).toBe('stored');
  expect(deps.verify).toHaveBeenCalledTimes(1);
  expect(deps.transfer).toHaveBeenCalledTimes(1);
});
it('reuses an unused ticket and does not replace a busy upload', async () => {
  const { deps, upload } = setup();
  deps.transfer.mockRejectedValueOnce(new Error('offline'));
  await expect(upload(image)).rejects.toThrow();
  deps.state.mockResolvedValueOnce({ verified: false, busy: true });
  await expect(upload(image)).rejects.toThrow('işleniyor');
  expect(await upload(image)).toBe('stored');
  expect(deps.create).toHaveBeenCalledTimes(1);
});
it('restarts if validation discarded the previous ticket', async () => {
  const { deps, upload } = setup();
  deps.verify.mockRejectedValueOnce(new Error('invalid image'));
  await expect(upload(image)).rejects.toThrow();
  deps.state.mockResolvedValue(null);
  await upload(image);
  expect(deps.create).toHaveBeenCalledTimes(2);
});
it('creates tickets sequentially while transferring different photos concurrently', async () => {
  let releaseFirst!: () => void;
  const first = new Promise<void>((resolve) => { releaseFirst = resolve; });
  let releaseTransfers!: () => void;
  const transfers = new Promise<void>((resolve) => { releaseTransfers = resolve; });
  let creating = 0;
  let peakCreating = 0;
  let transferring = 0;
  let peakTransferring = 0;
  let ticketNumber = 0;
  const deps = {
    create: vi.fn(async () => {
      peakCreating = Math.max(peakCreating, ++creating);
      if (++ticketNumber === 1) await first;
      creating--;
      return { token: `ticket-${ticketNumber}`, uploadUrl: 'url' };
    }),
    state: vi.fn(async () => null),
    transfer: vi.fn(async (_url: string, prepared: { uri: string }) => {
      peakTransferring = Math.max(peakTransferring, ++transferring);
      if (transferring === 2) releaseTransfers();
      await transfers;
      transferring--;
      return `stored-${prepared.uri}`;
    }),
    verify: vi.fn(async () => {}),
  };
  const upload = retryablePhotoUpload(deps);
  const results = Promise.all([upload(image), upload({ ...image, uri: 'second-photo' })]);
  await Promise.resolve(); await Promise.resolve();
  expect(deps.create).toHaveBeenCalledTimes(1);
  releaseFirst();
  expect(await results).toEqual(['stored-local-photo', 'stored-second-photo']);
  expect(peakCreating).toBe(1);
  expect(peakTransferring).toBe(2);
});
it('retries verification of the existing file after a verification transport failure', async () => {
  const { deps, upload } = setup();
  deps.verify.mockRejectedValueOnce(new Error('offline'));
  await expect(upload(image)).rejects.toThrow('offline');
  deps.state.mockResolvedValue({ storageId: 'stored', verified: false, busy: false });
  expect(await upload(image)).toBe('stored');
  expect(deps.transfer).toHaveBeenCalledTimes(1);
  expect(deps.create).toHaveBeenCalledTimes(1);
  expect(deps.verify).toHaveBeenCalledTimes(2);
});
it('does not allocate another ticket when the recovery query fails', async () => {
  const { deps, upload } = setup();
  deps.transfer.mockRejectedValueOnce(new Error('offline'));
  await expect(upload(image)).rejects.toThrow();
  deps.state.mockRejectedValueOnce(new Error('still offline'));
  await expect(upload(image)).rejects.toThrow('still offline');
  expect(deps.create).toHaveBeenCalledTimes(1);
  expect(deps.transfer).toHaveBeenCalledTimes(1);
  expect(await upload(image)).toBe('stored');
});
it('replaces a ticket near expiry instead of retrying an expired upload', async () => {
  vi.useFakeTimers();
  try {
    const { deps, upload } = setup();
    deps.transfer.mockRejectedValueOnce(new Error('offline'));
    await expect(upload(image)).rejects.toThrow();
    vi.advanceTimersByTime(15 * 60_000);
    expect(await upload(image)).toBe('stored');
    expect(deps.create).toHaveBeenCalledTimes(2);
    expect(deps.state).not.toHaveBeenCalled();
  } finally {
    vi.useRealTimers();
  }
});

it('bounds abandoned tickets and sweeps expired tickets on the next operation', async () => {
  vi.useFakeTimers();
  const NativeMap = Map;
  const maps: Map<unknown, unknown>[] = [];
  vi.stubGlobal('Map', class extends NativeMap { constructor() { super(); maps.push(this); } });
  const { deps, upload } = setup();
  vi.unstubAllGlobals();
  try {
    deps.transfer.mockRejectedValue(new Error('offline'));
    for (let i = 0; i < 1000; i++) await upload({ ...image, uri: `photo-${i}` }).catch(() => {});
    expect(maps[0].size).toBeLessThanOrEqual(32);
    expect(maps[0].has('photo-999')).toBe(true);
    vi.advanceTimersByTime(30 * 60_000);
    deps.transfer.mockResolvedValue('stored');
    await upload({ ...image, uri: 'fresh' });
    expect(maps[0].size).toBe(0);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});
