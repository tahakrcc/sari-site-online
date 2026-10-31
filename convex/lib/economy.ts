import { galleryProgression, type GalleryBusinessOwner } from '../../shared/galleryProgression';
import { galleryTier } from './gallery';
import { GALLERY_WEEKLY_UPKEEP } from '../../shared/economyConfig';

// ————————————————————— Ekonomi dengesi —————————————————————
// Oyunda para BASAN kaynaklar (günlük ödül, görev, seviye bonusu, NPC alımı) ile
// para ÇEKEN sink'ler (piyasa komisyonu, ilan ücreti, ekspertiz, galeri gideri)
// arasında denge kurar. Amaç: geç oyunda enflasyonu ve paranın anlamsızlaşmasını
// yavaşlatmak — erken/orta oyuncuyu cezalandırmadan.

// Haftalık galeri işletme gideri (sink). Galeri; komisyon, ekstra slot ve görünürlük
// avantajı sağlayan gelir getiren bir varlıktır; küçük bir işletme gideri tematik ve
// adildir. Tier'a göre sabit; bakiyeyi asla eksiye düşürmez (çağıran min ile keser).
export function galleryWeeklyUpkeep(level: number | GalleryBusinessOwner): number {
  return typeof level === 'number' ? GALLERY_WEEKLY_UPKEEP[galleryTier(level)] : galleryProgression(level).weeklyUpkeep;
}
