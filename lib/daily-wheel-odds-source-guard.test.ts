import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const source = fs.readFileSync(
  path.join(process.cwd(), 'components/rewards/DailyPrizeWheel.tsx'),
  'utf8',
);

describe('çark olasılık bilgisi', () => {
  it('oranları erişilebilir bir bilgi düğmesi ve şeffaf panelle gösterir', () => {
    expect(source).toContain('Ödül olasılıklarını göster');
    expect(source).toContain('%{reward.chancePercent}');
    expect(source).toContain('Toplam olasılık: %100');
    expect(source).toContain('Büyük ödüller daha nadirdir.');
  });
});
