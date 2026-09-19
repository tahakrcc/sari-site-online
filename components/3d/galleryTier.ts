// Saf yardımcı — three.js/@react-three İÇERMEZ. Hem web hem native ekranlar oyuncu
// seviyesine göre galeri katmanını hesaplar; böylece GalleryBuilding (drei importlu,
// three'yi sürükler) native bundle'a girmeden bu değer kullanılabilir.
export function getGalleryTier(level: number): 1 | 2 | 3 {
  if (level >= 25) return 3;
  if (level >= 15) return 2;
  return 1;
}
