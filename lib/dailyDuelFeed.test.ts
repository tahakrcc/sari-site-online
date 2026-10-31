import { describe, expect, it } from 'vitest';
import { dailyDuelFeedIndex } from './dailyDuelFeed';
import { dailyDuelFeedOrder } from '../shared/dailyDuels';

describe('duel feed selection', () => {
  it('preserves the selected identity when another row disappears or is inserted', () => {
    expect(dailyDuelFeedIndex(['b', 'c'], 'b', 1)).toBe(0);
    expect(dailyDuelFeedIndex(['x', 'a', 'b', 'c'], 'b', 1)).toBe(2);
  });
  it('moves to the next neighbour after voting, and handles the last row or empty feed', () => {
    expect(dailyDuelFeedIndex(['a', 'c', 'd'], 'b', 1)).toBe(1);
    expect(dailyDuelFeedIndex(['a', 'b'], 'c', 2)).toBe(1);
    expect(dailyDuelFeedIndex([], 'c', 2)).toBe(0);
  });
  it('keeps ordering stable for a viewer while distributing viewers across both directions', () => {
    const directions = Array.from({ length: 100 }, (_, i) => dailyDuelFeedOrder(`player-${i}`, '2026-10-08'));
    expect(directions.filter(order => order === 'asc')).toHaveLength(50);
    expect(dailyDuelFeedOrder('player-1', '2026-10-08')).toBe(dailyDuelFeedOrder('player-1', '2026-10-08'));
  });
});
