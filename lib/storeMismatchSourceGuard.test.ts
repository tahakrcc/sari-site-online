import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const serverSource = readFileSync(new URL('../convex/storeVerification.ts', import.meta.url), 'utf8');
const clientSource = readFileSync(new URL('../app/store.tsx', import.meta.url), 'utf8');

describe('hesap değiştirilmiş TestFlight işlemi koruması', () => {
  test('yalnızca daha önce deftere kaydedilmiş uyuşmaz işlemi temizlenebilir sayar', () => {
    expect(serverSource).toContain('isPurchaseRecordedRef');
    expect(serverSource).toContain("outcome: 'account_mismatch_pending'");
    expect(serverSource).toContain("outcome: 'stale_sandbox_transaction'");
  });

  test('kaydedilmemiş işlemi istemcide tüketmez', () => {
    const pendingBranch = clientSource.indexOf("result.outcome === 'account_mismatch_pending'");
    const nextFinish = clientSource.indexOf('finishRef.current({ purchase', pendingBranch);
    const branchEnd = clientSource.indexOf("const formattedCoins", pendingBranch);
    expect(pendingBranch).toBeGreaterThan(-1);
    expect(nextFinish === -1 || nextFinish > branchEnd).toBe(true);
    expect(clientSource).toContain('İşlem korunuyor; tüketilmedi');
  });
});
