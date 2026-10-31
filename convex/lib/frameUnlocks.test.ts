import { describe, expect, it } from 'vitest';
import { effectiveFrameUnlocks } from './leveling';
import { applyXp } from './xp';

describe('frame entitlements for existing accounts', () => {
  it('fills missing level rewards on an old level 100 account', () => {
    expect(effectiveFrameUnlocks(100, 'owner', ['standard', 'legend', 'admin']))
      .toEqual(expect.arrayContaining(['master', 'elite', 'admin']));
  });
  it('keeps level and role restrictions', () => {
    expect(effectiveFrameUnlocks(69)).not.toContain('master');
    expect(effectiveFrameUnlocks(70)).toContain('master');
    expect(effectiveFrameUnlocks(89)).not.toContain('elite');
    expect(effectiveFrameUnlocks(90)).toContain('elite');
    expect(effectiveFrameUnlocks(100, 'player', ['admin'])).not.toContain('admin');
  });
  it('unlocks the gallery signature only for a level 35 gallery owner and keeps it after earning', () => {
    expect(effectiveFrameUnlocks(35, 'player', [], false)).not.toContain('gallery-signature');
    expect(effectiveFrameUnlocks(34, 'player', [], true)).not.toContain('gallery-signature');
    expect(effectiveFrameUnlocks(35, 'player', [], true)).toContain('gallery-signature');
    expect(effectiveFrameUnlocks(35, 'player', ['gallery-signature'], false)).toContain('gallery-signature');
  });
  it('preserves an owner frame and earned frames after an XP award', () => {
    const result = applyXp({ xp: 0, level: 100, role: 'owner', profileFrame: 'admin', unlockedProfileFrames: ['admin', 'master', 'elite'] }, [{ reason: 'sale', label: 'Sale', amount: 10 }]);
    expect(result.profileFrame).toBe('admin');
    expect(result.unlockedProfileFrames).toEqual(expect.arrayContaining(['master', 'elite', 'admin']));
    expect(result.level).toBe(100);
  });
});
