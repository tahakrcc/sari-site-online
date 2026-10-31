import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const hookSource = readFileSync(new URL('../hooks/useVehicleModel.ts', import.meta.url), 'utf8');
const cacheSource = readFileSync(new URL('./vehicleModelCache.ts', import.meta.url), 'utf8');

describe('3D model yükleme ölçek koruması', () => {
  test('mobil uygulama bütün 3D model tablosuna abone olmaz', () => {
    expect(hookSource).not.toContain('api.vehicleModels.getAll');
    expect(hookSource).toContain('api.vehicleModels.getSource');
    expect(hookSource).toContain('useQueries');
  });

  test('yerel GLB cache anahtarı sunucudaki model sürümünü içerir', () => {
    expect(cacheSource).toContain('updatedAt: number');
    expect(cacheSource).toContain('`${safeSlug}-${version}`');
    expect(cacheSource).toContain('File.downloadFileAsync(sources[index], partial, { idempotent: true })');
  });
});
