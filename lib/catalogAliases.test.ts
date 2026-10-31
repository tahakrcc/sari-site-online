import { expect, it } from 'vitest';
import { vehicleCatalog, vehicleModelSlug } from '../data/catalog';

it('lists each shared brand once while keeping old vehicle names resolvable', () => {
  for (const [brand, models] of [
    ['Chevrol', ['Corvet C7', 'Impalo 1967']],
    ['Benetto', ['Antaros 7', 'Oceanis 46.1']],
  ] as const) {
    const matches = vehicleCatalog.filter(row => row.name === brand);
    expect(matches).toHaveLength(1);
    expect(matches[0].models.map(row => row.name)).toEqual(expect.arrayContaining([...models]));
  }
  expect(vehicleCatalog.some(row => row.name === 'Chevron' || row.name === 'Beneto')).toBe(false);
  expect(vehicleModelSlug('Chevron', 'Impalo 1967')).toBe('chevron-impalo-67');
  expect(vehicleModelSlug('Beneto', 'Oceanis 46.1')).toBe('beneto-oceanis-46-1');
});
