// Oyun zamanı: gerçek 2 saat = oyunda 1 gün → 12× hızlı.
// Öne çıkarma (promote) hakkı bu güne göre sıfırlanır.
export const GAME_SPEED = 12;
export const GAME_EPOCH = Date.UTC(2026, 0, 1, 0, 0, 0);

export function gameDayKey(nowMs: number) {
  const gameMs = GAME_EPOCH + (nowMs - GAME_EPOCH) * GAME_SPEED;
  const d = new Date(gameMs);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
