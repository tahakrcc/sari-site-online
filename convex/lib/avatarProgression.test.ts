import { describe, expect, it } from 'vitest';

import { mergeAvatarUnlocks, unlockedAvatarsForLevel } from '../../lib/avatarProgression';

describe('avatar progression', () => {
  it('starts every player with both driver variants', () => {
    expect(unlockedAvatarsForLevel(1)).toEqual(['driver', 'driver_female']);
  });

  it('unlocks level avatars at their thresholds', () => {
    expect(unlockedAvatarsForLevel(9)).toEqual(['driver', 'driver_female', 'racer', 'racer_female']);
    expect(unlockedAvatarsForLevel(15)).toEqual(['driver', 'driver_female', 'racer', 'racer_female', 'mechanic', 'mechanic_female', 'navigator', 'navigator_female']);
  });

  it('keeps achievement avatars permanently when unlocks merge', () => {
    expect(mergeAvatarUnlocks(['driver', 'collector'], unlockedAvatarsForLevel(5), ['dealer'])).toEqual([
      'driver', 'driver_female', 'racer', 'racer_female', 'dealer', 'dealer_female', 'collector', 'collector_female',
    ]);
    expect(mergeAvatarUnlocks(['mechanic_female'])).toEqual(['driver', 'driver_female', 'mechanic', 'mechanic_female']);
    expect(mergeAvatarUnlocks(['vehicle:SSO-RARE-0001'], [])).toContain('vehicle:SSO-RARE-0001');
  });
});
