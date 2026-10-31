import { describe, expect, test } from 'vitest';
import { compareNativeVersions, needsStoreUpdate } from './mobileVersionPolicy';

describe('minimum native version', () => {
  test('compares each numeric segment, not strings', () => {
    expect(compareNativeVersions('1.0.9', '1.0.10')).toBe(-1);
    expect(compareNativeVersions('1.2.0', '1.0.10')).toBe(1);
    expect(compareNativeVersions('1.0.10', '1.0.10')).toBe(0);
  });
  test('invalid or unavailable version does not lock out a player', () => {
    expect(compareNativeVersions('1.0', '1.0.9')).toBeNull();
    expect(needsStoreUpdate(null, '1.0.9')).toBe(false);
    expect(needsStoreUpdate('1.0.9', 'bad')).toBe(false);
  });
});
