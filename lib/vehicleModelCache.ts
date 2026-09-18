import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

// glb modellerini cihazda cache'ler: bir kez iner, sonraki açılışlarda yerelden yüklenir.
// Web'de dosya sistemi yok — tarayıcı zaten cache'ler, remote URL doğrudan döner.

const CACHE_DIR = 'vehicle-models';
// İndirilen modellerin toplam disk kullanımı için üst sınır. Model başına ~5-12 MB;
// bu sınır 1 GB ile 100-200 modele yeter. Aşılınca en eski (en az kullanılan) dosyalar silinir,
// böylece cache cihazda sınırsız büyümez.
const MAX_CACHE_BYTES = 1000 * 1024 * 1024; // 1000 MB (1 GB)

const memo = new Map<string, Promise<string>>();

const safeCachePart = (value: string) => value.replace(/[^a-z0-9-]/gi, '-').replace(/-+/g, '-');

export function ensureLocalModel(slug: string, remoteUrl: string, updatedAt: number): Promise<string> {
  if (Platform.OS === 'web') return Promise.resolve(remoteUrl);
  const safeSlug = safeCachePart(slug);
  const version = Number.isFinite(updatedAt) ? Math.max(0, Math.floor(updatedAt)) : 0;
  const cacheKey = `${safeSlug}-${version}`;
  const cached = memo.get(cacheKey);
  if (cached) return cached;

  const task = (async () => {
    const dir = new Directory(Paths.cache, CACHE_DIR);
    if (!dir.exists) dir.create({ intermediates: true });
    const file = new File(dir, `${cacheKey}.glb`);
    if (file.exists) return file.uri;
    await File.downloadFileAsync(remoteUrl, file, { idempotent: true });

    // Yeni dosya indi; gerekiyorsa cache'i sınıra çekmek için fırsatçı temizlik.
    // Eski sürümü bellek kilidinden çıkarırız; ekranda kullanılan dosyayı aniden
    // silmeyiz. Disk tavanı aşılırsa LRU temizliği güvenle kaldırabilir.
    for (const key of memo.keys()) {
      if (key !== cacheKey && key.startsWith(`${safeSlug}-`)) memo.delete(key);
    }
    void pruneCache(dir);
    return file.uri;
  })();

  memo.set(cacheKey, task);
  // İndirme başarısızsa tekrar denenebilsin diye memo'dan düş.
  task.catch(() => memo.delete(cacheKey));
  return task;
}

let pruning = false;

// Toplam cache boyutu sınırı aşarsa en eski değiştirilen dosyaları siler. Bu oturumda
// kullanımda olan (memo'daki) slug'lara dokunmaz — render sırasında dosya silinmesin.
// Tüm FS hataları yutulur; temizlik başarısız olsa da model yükleme etkilenmez.
async function pruneCache(dir: Directory): Promise<void> {
  if (pruning) return;
  pruning = true;
  try {
    const inUse = new Set([...memo.keys()].map((key) => `${key}.glb`));
    const entries = dir
      .list()
      .filter((entry): entry is File => entry instanceof File && entry.name.endsWith('.glb'));

    let total = 0;
    for (const entry of entries) total += entry.size ?? 0;
    if (total <= MAX_CACHE_BYTES) return;

    // En eski değiştirilen önce silinir (LRU'ya en yakın metrik: modificationTime).
    const evictable = entries
      .filter((entry) => !inUse.has(entry.name))
      .sort((a, b) => (a.modificationTime ?? 0) - (b.modificationTime ?? 0));

    for (const entry of evictable) {
      if (total <= MAX_CACHE_BYTES) break;
      const size = entry.size ?? 0;
      try {
        entry.delete();
        total -= size;
      } catch {
        // tek dosya silinemezse diğerlerine devam et
      }
    }
  } catch {
    // list/erişim hatası — sessizce geç
  } finally {
    pruning = false;
  }
}
