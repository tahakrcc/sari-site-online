import { describe, expect, it } from 'vitest';
import { QuerySnapshot } from './querySnapshot';

describe('query snapshot isolation', () => {
  it('keeps same-filter results, including resolved empty data', () => {
    const cache = new QuerySnapshot<number[]>();
    cache.selectScope('alice'); cache.set('category-a', [1], 100);
    expect(cache.get('category-a', 101)).toEqual([1]);
    expect(cache.get('category-b', 101)).toBeUndefined();
    cache.set('category-a', [], 102);
    expect(cache.get('category-a', 103)).toEqual([]);
  });
  it('expires data and clears it when account/auth changes', () => {
    const cache = new QuerySnapshot<number>();
    cache.selectScope('alice'); cache.set('a', 1, 0);
    expect(cache.get('a', 30_000)).toBeUndefined();
    cache.set('a', 1); cache.selectScope(''); cache.selectScope('alice');
    expect(cache.get('a')).toBeUndefined();
    cache.set('a', 1); cache.selectScope('bob');
    expect(cache.get('a')).toBeUndefined();
  });
  it('bounds retained filter combinations', () => {
    const cache = new QuerySnapshot<number>(2);
    cache.set('a', 1); cache.set('b', 2); cache.set('c', 3);
    expect(cache.get('a')).toBeUndefined();
    expect(cache.get('c')).toBe(3);
  });
});
