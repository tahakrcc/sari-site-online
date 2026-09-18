import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = readFileSync(new URL('../app/vehicle/repair/[id].tsx', import.meta.url), 'utf8');

describe('tamir alt eylem paneli koruması', () => {
  test('iOS ve Android güvenli alanında sabit kalır', () => {
    expect(source).toContain('useSafeAreaInsets');
    expect(source).toContain('contentInsetAdjustmentBehavior="automatic"');
    expect(source).toContain('styles.actionDock');
    expect(source).toContain("position: 'absolute'");
  });

  test('ücretli tamiri kullanıcı onayından sonra başlatır', () => {
    expect(source).toContain('Tamiri başlat');
    expect(source).toContain('Tamiri Onayla');
    expect(source).toContain('onPress={confirmRepair}');
  });
});
