import { describe, expect, it } from 'vitest';

import { systemListingCameraPoses, systemListingPhotoCount } from '../../lib/systemListingPhotos';

describe('system listing photography', () => {
  it('creates a deterministic four-photo set', () => {
    for (const vehicleId of ['SSO-A82F-7821', 'SSO-R77D-1089', 'SSO-MT25-1108', 'SSO-DN41-2806']) {
      const count = systemListingPhotoCount(vehicleId);
      expect(count).toBe(4);
      expect(systemListingCameraPoses(vehicleId)).toHaveLength(count);
    }
  });

  it('does not repeat a camera angle in one listing', () => {
    const poses = systemListingCameraPoses('SSO-A82F-7821');
    expect(new Set(poses.map((pose) => pose.join(','))).size).toBe(poses.length);
  });
});
