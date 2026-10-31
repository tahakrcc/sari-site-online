import { describe, expect, it } from 'vitest';
import { brandMarketEventForHour } from './brandMarketNews';

const HOUR = 60 * 60_000;

describe('marka piyasası haber olayları', () => {
  it('aynı marka ve saatte aynı sonucu üretir', () => {
    const at = Date.parse('2026-10-06T12:00:00Z');
    expect(brandMarketEventForHour('Aurin', at)).toEqual(brandMarketEventForHour('Aurin', at));
  });

  it('uzun dönemde hem yükselten hem düşüren seyrek olaylar üretir', () => {
    const start = Date.parse('2026-01-01T00:00:00Z');
    const events = Array.from({ length: 4_000 }, (_, index) => brandMarketEventForHour('Aurin', start + index * HOUR)).filter(Boolean);
    expect(events.length).toBeGreaterThan(10);
    expect(events.length).toBeLessThan(60);
    expect(events.some(event => event?.direction === 'up')).toBe(true);
    expect(events.some(event => event?.direction === 'down')).toBe(true);
  });
});
