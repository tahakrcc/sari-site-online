// Oyun zamanı: gerçek 2 saat = oyunda 1 gün (24 saat) → oyun 12× hızlı akar.
export const GAME_SPEED = 12;
// Oyun takvimi başlangıcı (gerçek = oyun bu anda hizalı, sonra 12× hızlanır).
const EPOCH = Date.UTC(2026, 0, 1, 0, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const WEEKDAYS = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
const WEEKDAYS_SHORT = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];

// Oyun tarihi "31.03.2026".
export function gameDateNumeric(realNow = Date.now()) {
  const d = new Date(gameNow(realNow));
  return `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
}

// Oyun gününün adı "Pazartesi".
export function gameWeekday(realNow = Date.now()) {
  return WEEKDAYS[new Date(gameNow(realNow)).getUTCDay()];
}
export function gameWeekdayShort(realNow = Date.now()) {
  return WEEKDAYS_SHORT[new Date(gameNow(realNow)).getUTCDay()];
}

// Gerçek ms → oyun ms.
export function toGameTime(realMs: number) {
  return EPOCH + (realMs - EPOCH) * GAME_SPEED;
}

export function gameNow(realNow = Date.now()) {
  return toGameTime(realNow);
}

// Oyun günü numarası (1'den başlar).
export function gameDayNumber(realNow = Date.now()) {
  return Math.floor((gameNow(realNow) - EPOCH) / DAY) + 1;
}

// Oyun saati "GG:DD".
export function gameClock(realNow = Date.now()) {
  const d = new Date(gameNow(realNow));
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

// Oyun tarihi "3 Mart 08:24".
export function formatGameDateTime(realMs: number) {
  const d = new Date(toGameTime(realMs));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

// Gerçek zaman damgasından oyun-zamanı göreli etiket ("2 sa önce").
export function formatGameRelative(realMs: number, realNow = Date.now()) {
  const elapsed = Math.max(0, (realNow - realMs) * GAME_SPEED);
  const min = Math.floor(elapsed / 60000);
  if (min < 1) return 'az önce';
  if (min < 60) return `${min} dk önce`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} sa önce`;
  const day = Math.floor(hr / 24);
  return `${day} gün önce`;
}
