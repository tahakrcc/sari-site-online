import { describe, expect, it } from 'vitest';
import { vehicleDisplayScale, VEHICLE_CATEGORY_FOOTPRINT } from './vehicleFootprint';

describe('vehicle display scale', () => {
  it('keeps motorcycles smaller than cars and boats with differently sized source meshes', () => {
    const motorcycle = vehicleDisplayScale('motorcycle', 1.2, 3.6);
    const automobile = vehicleDisplayScale('automobile', 5, 2.3);
    const marine = vehicleDisplayScale('marine', 10, 2.5);
    expect(1.2 * motorcycle).toBeLessThan(5 * automobile);
    expect(3.6 * motorcycle).toBeLessThan(2.3 * automobile);
    expect(1.2 * motorcycle).toBeLessThan(10 * marine);
  });

  it('caps a tall motorcycle even when its horizontal footprint is short', () => {
    const scale = vehicleDisplayScale('motorcycle', 0.8, 4);
    expect(scale).toBeCloseTo(1.8 / 4);
    expect(4 * scale).toBeLessThanOrEqual(1.8);
  });

  it('uses the category footprint for normally proportioned models', () => {
    const scale = vehicleDisplayScale('motorcycle', 4.6, 1);
    expect(scale).toBeCloseTo(VEHICLE_CATEGORY_FOOTPRINT.motorcycle / 4.6);
  });
});
