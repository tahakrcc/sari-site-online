// "Sistem" görünümlü rezerve kullanıcı adları. Bu adlara sahip oyuncu kayıtları
// gerçek oyuncu değildir (sistem pazarı/alıcı gibi) ve KULLANICIYA GÖRÜNMEZ:
// oyuncu rehberinde, aramada, liderlik tablosunda ve galeri listesinde listelenmez.
// Sunucu sorguları bu seti kullanarak filtreler.
export const SYSTEM_USERNAMES = ['sistempazari', 'sistem-pazari', 'sistem-alici', 'system-market'] as const;

const SET = new Set<string>(SYSTEM_USERNAMES);

export function isSystemUsername(username?: string | null): boolean {
  return username != null && SET.has(username);
}
