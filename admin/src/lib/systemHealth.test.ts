import { describe, expect, it } from 'vitest';

import { getSystemHealth } from './systemHealth';

const clearHealth = {
  incidents: { open: { count: 0 } },
  storeFinalization: { failed: { count: 0 } },
};

describe('getSystemHealth', () => {
  it('keeps loading and missing replenishment data unknown', () => {
    expect(getSystemHealth(undefined, { errors: 0 })).toBe('unknown');
    expect(getSystemHealth(clearHealth, undefined)).toBe('unknown');
    expect(getSystemHealth(clearHealth, null)).toBe('unknown');
  });

  it('shows healthy only after both snapshots have arrived without issues', () => {
    expect(getSystemHealth(clearHealth, { errors: 0 })).toBe('healthy');
    expect(getSystemHealth(clearHealth, { errors: 1 })).toBe('warning');
    expect(getSystemHealth({ ...clearHealth, incidents: { open: { count: 1 } } }, { errors: 0 })).toBe('warning');
  });
});
