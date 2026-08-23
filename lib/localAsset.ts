// Yerel Convex backend'i (npx convex dev) storage URL'lerini KENDİ adresine göre
// üretir: http://127.0.0.1:3210/api/storage/... — telefon/başka cihaz 127.0.0.1'e
// ulaşamaz. Bu yardımcı, localhost/127.0.0.1 kökenli storage URL'lerini
// EXPO_PUBLIC_CONVEX_URL (LAN IP) köküne çevirir. Bulut (*.convex.cloud) URL'lerine
// ve zaten LAN olan adreslere dokunmaz; üretimde etkisizdir.
const CONVEX_ORIGIN = (() => {
  const raw = process.env.EXPO_PUBLIC_CONVEX_URL ?? '';
  const match = raw.match(/^https?:\/\/[^/]+/);
  return match ? match[0] : '';
})();

export function localAsset<T extends string | undefined | null>(url: T): T {
  if (!url || !CONVEX_ORIGIN) return url;
  return url.replace(/^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i, CONVEX_ORIGIN) as T;
}
