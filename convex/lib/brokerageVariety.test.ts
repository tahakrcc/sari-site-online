import { describe, expect, test } from 'vitest';
import { brokerageVarietyWeight as weight } from './brokerageVariety';
const candidate = { candidateId: 'a', model3d: 'car-a', visualKey: 'murat' };
const seen = { ...candidate, foundAt: 1 };
describe('normal arama çeşitliliği', () => {
  test('ilk aramada ve farklı karşılaşmada yönetici ağırlığını korur', () => {
    expect(weight(10, candidate, [])).toBe(10);
    expect(weight(10, candidate, [{ candidateId: 'b', model3d: 'car-b', visualKey: 'emre', foundAt: 1 }])).toBe(10);
  });
  test('aynı adayı, modeli ve satıcıyı ayrı ayrı azaltır', () => {
    expect(weight(25, candidate, [seen])).toBe(1);
    expect(weight(17, candidate, [{ ...seen, candidateId: 'new-version' }])).toBe(1);
    expect(weight(9, candidate, [{ ...seen, candidateId: 'b', model3d: 'car-b' }])).toBe(1);
  });
  test('henüz açılmamış sonuçlar ve boş eski kimlikler etkisizdir', () => {
    expect(weight(10, candidate, [candidate])).toBe(10);
    expect(weight(10, {}, [{ foundAt: 1 }])).toBe(10);
  });
  test('son beş görülen karşılaşmayla sınırlı ve yakın tekrar daha etkilidir', () => {
    const other = { model3d: 'car-b', foundAt: 1 };
    expect(weight(10, candidate, [seen, other])).toBeLessThan(weight(10, candidate, [other, seen]));
    expect(weight(10, candidate, [...Array(5).fill(other), seen])).toBe(10);
  });
  test('tek aday hiçbir zaman sıfır ağırlıkla engellenmez; temel ağırlık oranı korunur', () => {
    const history = Array(5).fill(seen);
    expect(weight(1, candidate, history)).toBeGreaterThan(0);
    expect(weight(10, candidate, history)).toBeCloseTo(weight(1, candidate, history) * 10, 12);
  });
});
