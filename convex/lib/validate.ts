// Sunucu tarafı sayısal girdi doğrulaması. İstemci ne gönderirse göndersin,
// mutation'lar geçersiz (NaN/Infinity/negatif/absürt) tutarları reddetmelidir.

// Oyun ekonomisinin üst sınırı (sistem oyuncusu bakiyesi 1e12). Bunun üstü kabul edilmez.
export const MAX_AMOUNT = 1_000_000_000_000;

// Pozitif, sonlu ve makul üst sınır içinde bir tutar olduğunu doğrular.
export function assertAmount(value: number, label = 'Tutar'): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} geçersiz.`);
  if (value <= 0) throw new Error(`${label} sıfırdan büyük olmalıdır.`);
  if (value > MAX_AMOUNT) throw new Error(`${label} çok yüksek.`);
  return value;
}

// Tam sayıya yuvarlanmış tutar (kuruş/ondalık istenmeyen alanlar için).
export function assertWholeAmount(value: number, label = 'Tutar'): number {
  assertAmount(value, label);
  return Math.round(value);
}
