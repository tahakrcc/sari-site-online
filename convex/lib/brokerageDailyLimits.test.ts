import { describe, expect, it } from 'vitest';
import { brokerageCompletionAllowed, brokerageDay, brokerageRemaining } from './brokerageDailyLimits';

describe('brokerage completed transaction rights', () => {
  it('uses the Istanbul calendar day at midnight', () => {
    expect(brokerageDay(Date.parse('2026-10-28T20:59:59Z'))).toBe('2026-10-28');
    expect(brokerageDay(Date.parse('2026-10-28T21:00:00Z'))).toBe('2026-10-29');
  });

  it('never spends a right before settlement and floors remaining at zero after an admin reduction', () => {
    expect(brokerageRemaining(3, 0)).toBe(3);
    expect(brokerageRemaining(3, 2)).toBe(1);
    expect(brokerageRemaining(1, 2)).toBe(0);
    expect(brokerageCompletionAllowed(1, 2, false)).toBe(false);
    expect(brokerageCompletionAllowed(1, 2, true)).toBe(true);
  });

  it('rejects malformed limits and counters', () => {
    expect(() => brokerageRemaining(-1, 0)).toThrow('BROKERAGE_INVALID_DAILY_LIMIT');
    expect(() => brokerageRemaining(3, -1)).toThrow('BROKERAGE_INVALID_DAILY_LIMIT');
  });
});
