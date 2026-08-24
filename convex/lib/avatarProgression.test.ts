import { describe, expect, it } from 'vitest';

import { mergeAvatarUnlocks, unlockedAvatarsForLevel } from '../../lib/avatarProgression';

describe('avatar progression', () => {
  it('starts every player with only the driver avatar', () => {
    expect(unlockedAvatarsForLevel(1)).toEqual(['driver']);
  });

  it('unlocks level avatars at their thresholds', () => {
    expect(unlockedAvatarsForLevel(9)).toEqual(['driver', 'racer']);
    expect(unlockedAvatarsForLevel(15)).toEqual(['driver', 'racer', 'mechanic', 'navigator']);
  });

  it('keeps achievement avatars permanently when unlocks merge', () => {
    expect(mergeAvatarUnlocks(['driver', 'collector'], unlockedAvatarsForLevel(5), ['dealer'])).toEqual(['driver', 'racer', 'dealer', 'collector']);
    expect(mergeAvatarUnlocks(['vehicle:SSO-RARE-0001'], [])).toContain('vehicle:SSO-RARE-0001');
  });
});
