import { useSafeRouter } from '@/lib/navigation';

// Detaydan açılan yeni detay da geçmişe eklenir. Böylece ilan → satıcı → galeri
// veya oyuncu → ilan zincirinde geri düğmesi kullanıcının geldiği ekrana döner.
export function useGo() {
  const router = useSafeRouter();
  return (path: string) => router.push(path as any);
}
