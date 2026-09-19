import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListingUploadPipeline } from './listingUploadPipeline';
import { parallelMap } from './parallelMap';

afterEach(() => vi.useRealTimers());
describe('bounded listing photo pipeline', () => {
  it('keeps ordering and limits in-flight work to two', async () => {
    let active = 0; let peak = 0;
    const result = await parallelMap([1, 2, 3, 4], 2, async (value) => {
      peak = Math.max(peak, ++active);
      await Promise.resolve();
      active--;
      return value * 2;
    });
    expect(result).toEqual([2, 4, 6, 8]);
    expect(peak).toBe(2);
  });

  it('drains workers before allowing retry and does not start more after failure', async () => {
    let finish!: () => void;
    const gate = new Promise<void>((resolve) => { finish = resolve; });
    const calls: number[] = [];
    let settled = false;
    const pending = parallelMap([0, 1, 2], 2, async (value) => {
      calls.push(value);
      if (value === 0) throw new Error('offline');
      await gate;
      return value;
    }).catch((error) => { settled = true; return error; });
    await Promise.resolve(); await Promise.resolve();
    expect(settled).toBe(false);
    finish();
    expect((await pending).message).toBe('offline');
    expect(calls).toEqual([0, 1]);
  });

  it('warms locally, reuses verified successes and retries only failed images', async () => {
    const prepare = vi.fn(async (uri: string) => ({ uri, contentType: 'image/jpeg' }));
    let fail = true;
    const upload = vi.fn(async ({ uri }: { uri: string }) => {
      if (uri === 'b' && fail) throw new Error('offline');
      return `storage-${uri}`;
    });
    const pipeline = new ListingUploadPipeline({ prepare, upload });
    await pipeline.warm(['a', 'b']);
    expect(upload).not.toHaveBeenCalled();
    await expect(pipeline.publish(['a', 'b'], () => {})).rejects.toThrow('offline');
    fail = false;
    const progress = vi.fn();
    expect(await pipeline.publish(['a', 'b'], progress)).toEqual(['storage-a', 'storage-b']);
    expect(prepare).toHaveBeenCalledTimes(2);
    expect(upload.mock.calls.map(([value]) => value.uri)).toEqual(['a', 'b', 'b']);
    expect(progress).toHaveBeenLastCalledWith(2, 2);
  });

  it('expires verified uploads, retries failed preparation and isolates drafts', async () => {
    vi.useFakeTimers();
    const prepare = vi.fn().mockRejectedValueOnce(new Error('prepare')).mockImplementation(async (uri: string) => ({ uri, contentType: 'image/jpeg' }));
    const upload = vi.fn(async () => 'id');
    const pipeline = new ListingUploadPipeline({ prepare, upload });
    await expect(pipeline.warm(['a'])).rejects.toThrow('prepare');
    await pipeline.publish(['a'], () => {});
    vi.advanceTimersByTime(10 * 60_000);
    await pipeline.publish(['a'], () => {});
    await new ListingUploadPipeline({ prepare, upload }).publish(['a'], () => {});
    expect(upload).toHaveBeenCalledTimes(3);
  });
});
