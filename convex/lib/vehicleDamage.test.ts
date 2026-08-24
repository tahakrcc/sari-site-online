import { describe, expect, test } from 'vitest';
import {
  accumulatePartDamage,
  damagedPartsForEvent,
  deterministicRepairRoll,
  inferLegacyPartDamage,
  inferDamageClass,
  maxDamageClass,
  randomPartDamageSeverity,
  repairOutcomeForSeverity,
  totalLossRepairChance,
} from './vehicleDamage';

describe('vehicle damage and repair outcomes', () => {
  test('maps part damage to local paint, paint or replacement', () => {
    expect(repairOutcomeForSeverity(30)).toBe('local_paint');
    expect(repairOutcomeForSeverity(31)).toBe('painted');
    expect(repairOutcomeForSeverity(65)).toBe('painted');
    expect(repairOutcomeForSeverity(66)).toBe('replaced');
  });

  test('uses an accident-specific damage range for each part', () => {
    expect(randomPartDamageSeverity('light', (_min, max) => max)).toBe(30);
    expect(randomPartDamageSeverity('medium', (min) => min)).toBe(35);
    expect(randomPartDamageSeverity('heavy', (min) => min)).toBe(66);
    expect(randomPartDamageSeverity('total_loss', (_min, max) => max)).toBe(100);
  });

  test('keeps heavy damage and total loss separate', () => {
    expect(maxDamageClass('medium', 'heavy')).toBe('heavy');
    expect(maxDamageClass('total_loss', 'light')).toBe('total_loss');
    expect(inferDamageClass({
      latestAccidentSeverity: 'heavy',
      damagedPartCount: 6,
      repairCost: 900_000,
      marketValue: 2_000_000,
    })).toBe('heavy');
    expect(inferDamageClass({
      latestAccidentSeverity: 'heavy',
      damagedPartCount: 9,
      repairCost: 1_500_000,
      marketValue: 2_000_000,
    })).toBe('total_loss');
    expect(inferDamageClass({
      storedClass: 'heavy',
      latestAccidentSeverity: 'heavy',
      damagedPartCount: 9,
      repairCost: 1_500_000,
      marketValue: 2_000_000,
    })).toBe('heavy');
  });

  test('uses approved total-loss repair chances and a stable roll', () => {
    expect(totalLossRepairChance(4)).toBe(55);
    expect(totalLossRepairChance(5)).toBe(35);
    expect(totalLossRepairChance(8)).toBe(15);
    expect(deterministicRepairRoll('SSO-TEST-0001', 2)).toBe(
      deterministicRepairRoll('SSO-TEST-0001', 2),
    );
  });

  test('repeated damage accumulates without exceeding 100', () => {
    expect(accumulatePartDamage(40, 50)).toBe(70);
    expect(accumulatePartDamage(90, 40)).toBe(100);
  });

  test('infers a compatible severity for legacy damaged vehicles', () => {
    const light = inferLegacyPartDamage({ vehicleGameId: 'SSO-TEST-0001', part: 'hood', damagedPartCount: 1, repairCost: 20_000, marketValue: 1_000_000 });
    const medium = inferLegacyPartDamage({ vehicleGameId: 'SSO-TEST-0001', part: 'hood', damagedPartCount: 3, repairCost: 200_000, marketValue: 1_000_000 });
    const heavy = inferLegacyPartDamage({ vehicleGameId: 'SSO-TEST-0001', part: 'hood', damagedPartCount: 6, repairCost: 500_000, marketValue: 1_000_000 });

    expect(repairOutcomeForSeverity(light)).toBe('local_paint');
    expect(repairOutcomeForSeverity(medium)).toBe('painted');
    expect(repairOutcomeForSeverity(heavy)).toBe('replaced');
  });

  test('keeps old accident text and displayed parts consistent', () => {
    const description = 'Kaput, Sol Ön Kapı kısımlarında hasar oluştu.';
    expect(damagedPartsForEvent(description)).toEqual(['hood', 'left_front_door']);
    expect(damagedPartsForEvent(description, ['roof', 'roof'])).toEqual(['roof']);
    expect(damagedPartsForEvent('Yakıt deposu ve Egzoz hasar gördü.')).toEqual(['fuel_tank', 'exhaust']);
  });
});
