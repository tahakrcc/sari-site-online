import { describe, expect, test } from 'vitest';
import { tradeCashFlow } from './tradeHistory';

describe('takas geçmişindeki nakit yönü', () => {
  test('yeni kayıtta parayı ödeyen ve alan oyuncuya doğru yönü gösterir', () => {
    const record = { tradeCashAmount: 100_000, tradeCashPayerId: 'teklif-veren' };
    expect(tradeCashFlow(record, 'teklif-veren')).toBe('paid');
    expect(tradeCashFlow(record, 'ilan-sahibi')).toBe('received');
  });

  test('nakitsiz ve eski kayıtlarda da doğru metin yönü korunur', () => {
    expect(tradeCashFlow({ tradeCashAmount: 0 }, 'oyuncu')).toBe('none');
    expect(tradeCashFlow({ tradeCashAmount: 25_000, tradeFee: 1_000 }, 'oyuncu')).toBe('paid');
    expect(tradeCashFlow({ tradeCashAmount: 25_000 }, 'oyuncu')).toBe('received');
  });
});
