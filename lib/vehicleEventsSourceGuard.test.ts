import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = readFileSync(new URL('../app/profile/events.tsx', import.meta.url), 'utf8');
const serverSource = readFileSync(new URL('../convex/vehicles.ts', import.meta.url), 'utf8');

describe('araç olayları sayfalama koruması', () => {
  test('eski geçmiş bağlantısı envantere yönlenir ve geçmiş sorgusu çalıştırmaz', () => {
    expect(source).not.toContain('onEndReached=');
    expect(source).not.toContain('onEndReachedThreshold=');
    expect(source).toContain('<Redirect href="/inventory"');
    expect(source).not.toContain('useMyVehicleEvents');
  });

  test('kişisel akışı doğrudan oyuncu ve olay tarihi indeksinden sayfalar', () => {
    const queryStart = serverSource.indexOf('export const myVehicleEventsPaged');
    const queryEnd = serverSource.indexOf('export const myGarageConditionsForVehicles', queryStart);
    const querySource = serverSource.slice(queryStart, queryEnd);
    expect(querySource).toContain("withIndex('by_playerId_and_createdAt'");
    expect(querySource).toContain(".order('desc')");
    expect(querySource).not.toContain("withIndex('by_owner'");
    expect(querySource).not.toContain('.take(100)');
  });
});
