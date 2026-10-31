import { describe, expect, it, vi } from 'vitest';
import { ConvexError } from 'convex/values';
import { handleInspectionFailure } from './inspectionCompletion';

describe('inspection completion failures', () => {
  it('cancels terminal errors without scheduling another retry', () => {
    const cancel = vi.fn();
    const retry = vi.fn();
    handleInspectionFailure(new ConvexError({ code: 'INSPECTION_CANCELLED', message: 'Ücret alınmadı.' }), { cancel, retry });
    expect(cancel).toHaveBeenCalledWith('Ücret alınmadı.');
    expect(retry).not.toHaveBeenCalled();
  });
  it.each([new Error('Network disconnected'), new ConvexError('temporary failure')])('retries transient failures: %s', error => {
    const cancel = vi.fn();
    const retry = vi.fn();
    handleInspectionFailure(error, { cancel, retry });
    expect(retry).toHaveBeenCalledOnce();
    expect(cancel).not.toHaveBeenCalled();
  });
});

import { pruneInspectionRetries } from './inspectionCompletion';
it('releases externally cancelled retries and preserves current retry delays', () => {
  const retries = new Map(Array.from({ length: 1000 }, (_, i) => [`car-${i}`, 10_000]));
  pruneInspectionRetries(retries, { 'car-999': {} });
  expect([...retries]).toEqual([['car-999', 10_000]]);
  pruneInspectionRetries(retries, {});
  expect(retries.size).toBe(0);
});
