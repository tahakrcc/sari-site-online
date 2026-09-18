import { describe, expect, it } from 'vitest';

import { districtsByProvince, districtsFor, provinces } from '@/data/locations';

describe('Türkiye konum verisi', () => {
  it('81 ilin tamamını ve 973 ilçe seçeneğini içerir', () => {
    expect(provinces).toHaveLength(81);
    expect(Object.keys(districtsByProvince)).toHaveLength(81);
    expect(Object.values(districtsByProvince).flat()).toHaveLength(973);
  });

  it('her il için tekrarsız ve dolu bir ilçe listesi sağlar', () => {
    for (const province of provinces) {
      const districts = districtsFor(province);
      expect(districts.length, province).toBeGreaterThan(0);
      expect(new Set(districts).size, province).toBe(districts.length);
    }
  });

  it('eksik görünen Adana ve büyükşehir ilçe listelerini tam tutar', () => {
    expect(districtsFor('Adana')).toHaveLength(15);
    expect(districtsFor('Adana')).toEqual(expect.arrayContaining(['Aladağ', 'Ceyhan', 'Pozantı', 'Yumurtalık']));
    expect(districtsFor('İstanbul')).toHaveLength(39);
    expect(districtsFor('Ankara')).toHaveLength(25);
  });
});
