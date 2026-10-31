import { expect, it } from 'vitest';
import { RecentAcknowledgements } from './recentAcknowledgements';
it('keeps recent acknowledgements bounded across 1000 sales', () => {
  const recent = new RecentAcknowledgements();
  for (let i = 0; i < 1000; i++) recent.add(String(i));
  expect((recent as any).ids.size).toBe(128);
  expect(recent.has('999')).toBe(true);
  expect(recent.has('0')).toBe(false);
});
it('suppresses stale pending rows until the server removes them', () => {
  const recent = new RecentAcknowledgements();
  recent.add('sold');
  recent.reconcile(['sold', 'next']);
  expect(['sold', 'next'].filter(id => !recent.has(id))).toEqual(['next']);
  recent.reconcile(['next']);
  expect((recent as any).ids.size).toBe(0);
});
it('refreshes duplicate acknowledgements without consuming another slot', () => {
  const recent = new RecentAcknowledgements(2);
  recent.add('a'); recent.add('b'); recent.add('a'); recent.add('c');
  expect(recent.has('a')).toBe(true);
  expect(recent.has('b')).toBe(false);
});
