// Kazanılabilir rozetler. Profilde tek bir rozet takılabilir (Görünüm ekranından
// avatar/çerçeve gibi seçilir). Çoğu rozet başarımlarla açılır; biri haftalık
// galeri şampiyonluğuyla. Bu dosya SAF'tır (React Native bağımlılığı yok) — hem
// istemci (@/data/badges) hem sunucu (convex → ../data/badges) kullanır.

// icon: Görsel bulunamadığında kullanılan AppIcon yedek simge anahtarı.
export type BadgeDef = { id: string; label: string; icon: string; description: string; rank?: 1 | 2 | 3; hidden?: boolean };

// Rozet kimliği başarım id'siyle eşleşir (weekly-champion hariç, o yarışmadan gelir).
export const BADGES: BadgeDef[] = [
  { id: 'system-admin', label: 'Sistem Yöneticisi', icon: 'shield', description: 'Sahibinden Oyun sistem yöneticisi.', hidden: true },
  { id: 'weekly-champion', label: 'Haftanın Galerisi', icon: 'crown', description: 'Haftalık galeri oylamasını 1. sırada bitir.' },
  { id: 'bp-season-one', label: 'Sezon Yolcusu', icon: 'star', description: 'İlk Battle Pass sezonunda 5. seviyeye ulaş.' },
  { id: 'weekly-leader-gold', label: 'Haftanın Lideri', icon: 'trophy', rank: 1, description: 'Haftalık liderlik tablosunu 1. sırada bitir.' },
  { id: 'weekly-leader-silver', label: 'Haftanın İkincisi', icon: 'trophy', rank: 2, description: 'Haftalık liderlik tablosunu 2. sırada bitir.' },
  { id: 'weekly-leader-bronze', label: 'Haftanın Üçüncüsü', icon: 'trophy', rank: 3, description: 'Haftalık liderlik tablosunu 3. sırada bitir.' },
  { id: 'first-sale', label: 'İlk Satış', icon: 'key', description: 'İlk aracını sat.' },
  { id: 'ten-sales', label: 'Piyasa Isındı', icon: 'flame', description: '10 başarılı satış yap.' },
  { id: 'market-veteran', label: 'Pazar Ustası', icon: 'trophy', description: '25 başarılı satışa ulaş.' },
  { id: 'high-roller', label: 'Büyük Oyuncu', icon: 'diamond', description: '20M ₺ işlem hacmine ulaş.' },
  { id: 'profit-master', label: 'Kâr Ustası', icon: 'chartUp', description: '5M ₺ toplam kâra ulaş.' },
  { id: 'gallery-founder', label: 'Galeri Sahibi', icon: 'building', description: 'Kendi galerini kur.' },
  { id: 'level-25', label: 'Uzman Tüccar', icon: 'star', description: 'Seviye 25’e ulaş.' },
  { id: 'level-50', label: 'Efsane', icon: 'crown', description: 'Seviye 50’ye ulaş.' },
  { id: 'level-100', label: 'Efsane Galerici', icon: 'diamond', description: 'Seviye 100’e ulaş.' },
  { id: 'trusted-seller', label: 'Güvenilir Satıcı', icon: 'verified', description: '4.5+ itibar puanına ulaş.' },
  { id: 'well-known', label: 'Tanınan Satıcı', icon: 'megaphone', description: '10 takipçiye ulaş.' },
  { id: 'album-road-v1-25', label: 'Cilt 1 Bronz', icon: 'rare', description: 'Ekonomik araçlar cildinin %25’ini tamamla.' },
  { id: 'album-road-v1-50', label: 'Cilt 1 Gümüş', icon: 'rare', description: 'Ekonomik araçlar cildinin %50’sini tamamla.' },
  { id: 'album-road-v1-75', label: 'Cilt 1 Altın', icon: 'rare', description: 'Ekonomik araçlar cildinin %75’ini tamamla.' },
  { id: 'album-road-v1', label: 'Cilt 1 Koleksiyoncusu', icon: 'rare', description: 'Ekonomik araçlar cildini tamamla.' },
  { id: 'album-road-v2-25', label: 'Cilt 2 Bronz', icon: 'rare', description: 'Orta değerli araçlar cildinin %25’ini tamamla.' },
  { id: 'album-road-v2-50', label: 'Cilt 2 Gümüş', icon: 'rare', description: 'Orta değerli araçlar cildinin %50’sini tamamla.' },
  { id: 'album-road-v2-75', label: 'Cilt 2 Altın', icon: 'rare', description: 'Orta değerli araçlar cildinin %75’ini tamamla.' },
  { id: 'album-road-v2', label: 'Cilt 2 Koleksiyoncusu', icon: 'rare', description: 'Orta değerli araçların cildini tamamla.' },
  { id: 'album-road-v3-25', label: 'Cilt 3 Bronz', icon: 'rare', description: 'Yüksek değerli araçlar cildinin %25’ini tamamla.' },
  { id: 'album-road-v3-50', label: 'Cilt 3 Gümüş', icon: 'rare', description: 'Yüksek değerli araçlar cildinin %50’sini tamamla.' },
  { id: 'album-road-v3-75', label: 'Cilt 3 Altın', icon: 'rare', description: 'Yüksek değerli araçlar cildinin %75’ini tamamla.' },
  { id: 'album-road-v3', label: 'Cilt 3 Koleksiyoncusu', icon: 'rare', description: 'Yüksek değerli araçların cildini tamamla.' },
];

export const badgeById = (id?: string | null): BadgeDef | undefined =>
  id ? BADGES.find((b) => b.id === id) : undefined;

// Bir oyuncunun açtığı rozet id'leri.
// achievementIds: kazanılan başarım id'leri; everChampion: en az bir kez 1. oldu mu.
export function earnedBadgeIds(achievementIds: readonly string[], everChampion: boolean, temporaryBadgeId?: string, isAdmin?: boolean): string[] {
  const have = new Set(achievementIds);
  return BADGES.filter((b) => {
    if (b.id === 'system-admin') return isAdmin;
    if (b.id === 'weekly-champion') return everChampion;
    if (b.id.startsWith('weekly-leader-')) return b.id === temporaryBadgeId;
    return have.has(b.id);
  }).map((b) => b.id);
}
