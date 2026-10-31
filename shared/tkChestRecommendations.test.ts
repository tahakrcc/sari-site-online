import { describe, expect, it } from 'vitest';
import { CATALOG_SEED } from '../convex/lib/catalogSeed';
import { chestExclusionReason, chestTierForCandidate, recommendedChestPools } from './tkChestRecommendations';

const candidate = (id: string, marketValue: number, category = 'automobile') => ({ id, brand: id, model: id, category, marketValue });

describe('sandık havuzu önerisi', () => {
  it('üç sandıkta grupları tam yüzde 100 olarak paylaştırır', () => {
    const pools = recommendedChestPools([
      candidate('low-a', 500_000), candidate('low-b', 800_000), candidate('low-c', 1_000_000), candidate('low-d', 1_400_000),
      candidate('mid-a', 1_500_000), candidate('mid-b', 2_000_000), candidate('mid-c', 2_500_000), candidate('mid-d', 3_000_000),
      candidate('high-a', 3_500_000), candidate('high-b', 5_000_000), candidate('high-c', 8_000_000),
      candidate('elite-a', 15_000_000), candidate('elite-b', 30_000_000),
      candidate('boat', 4_000_000, 'marine'), candidate('classic', 1_000_000, 'classic'),
    ]);
    expect(pools.city?.reduce((sum, row) => sum + row.weight, 0)).toBe(10_000);
    expect(pools.garage?.reduce((sum, row) => sum + row.weight, 0)).toBe(10_000);
    expect(pools.prestige?.reduce((sum, row) => sum + row.weight, 0)).toBe(10_000);
    expect(pools.city?.map(row => row.id)).toEqual(['low-a', 'low-b', 'low-c', 'low-d']);
    expect(pools.garage?.map(row => row.id)).toEqual(['mid-a', 'mid-b', 'mid-c', 'mid-d']);
    expect(pools.prestige?.map(row => row.id)).toEqual(['high-a', 'boat', 'high-b', 'high-c', 'elite-a']);
    expect(Object.values(pools).flatMap(rows => rows ?? []).some(row => row.id === 'elite-b')).toBe(false);
    expect(pools.city![0].weight).toBeGreaterThan(pools.city![3].weight);
  });

  it('eksik fiyat sınıfında sandığı hazır göstermez', () => {
    const pools = recommendedChestPools([candidate('low', 500_000), candidate('mid', 2_000_000)]);
    expect(pools.city).toHaveLength(1);
    expect(pools.garage).toHaveLength(1);
    expect(pools.prestige).toBeNull();
  });

  it('klasikleri ve 20 milyon ₺ üstünü hariç tutar, diğer araç türlerini fiyatla sınıflar', () => {
    expect(chestExclusionReason(candidate('classic', 300_000, 'classic'))).toContain('Klasik');
    expect(chestTierForCandidate(candidate('classic', 300_000, 'classic'))).toBeNull();
    expect(chestTierForCandidate(candidate('motor', 500_000, 'motorcycle'))).toBe('city');
    expect(chestTierForCandidate(candidate('boat', 4_000_000, 'marine'))).toBe('prestige');
    expect(chestTierForCandidate(candidate('luxury', 20_000_000))).toBeNull();
    expect(chestTierForCandidate(candidate('boundary-city', 1_499_999))).toBe('city');
    expect(chestTierForCandidate(candidate('boundary-garage', 1_500_000))).toBe('garage');
    expect(chestTierForCandidate(candidate('boundary-prestige', 3_500_000))).toBe('prestige');
  });

  it('112 modellik temel fiyat kataloğunda her uygun modeli tek sandığa atar', () => {
    const candidates = CATALOG_SEED.map((row, index) => candidate(String(index), row.baseMarketValue, row.category));
    expect(candidates).toHaveLength(112);
    const pools = recommendedChestPools(candidates);
    expect(pools.city).toHaveLength(36);
    expect(pools.garage).toHaveLength(38);
    expect(pools.prestige).toHaveLength(22);
    const included = Object.values(pools).flatMap(rows => rows ?? []);
    expect(new Set(included.map(row => row.id)).size).toBe(96);
    for (const rows of Object.values(pools)) {
      expect(rows?.reduce((sum, row) => sum + row.weight, 0)).toBe(10_000);
      expect(rows?.every(row => row.weight > 0)).toBe(true);
    }
  });

  it('orta fiyat sınıfındaki 41 modelin tümünü havuza alır', () => {
    const candidates = Array.from({ length: 41 }, (_, index) => candidate(`garage-${index}`, 2_000_000 + index * 1_000));
    const pool = recommendedChestPools(candidates).garage;
    expect(pool).toHaveLength(41);
    expect(pool?.reduce((sum, row) => sum + row.weight, 0)).toBe(10_000);
  });
});
