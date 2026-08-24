import { useRouter, useSegments } from 'expo-router';

// "Gezinme detayı" sayfaları: kullanıcı bunlar arasında serbestçe dolaşır
// (araç → satıcı profili → başka araç ...). Bir detaydan diğerine geçerken yığına
// eklenmek yerine mevcut detay REPLACE edilir; böylece "geri" tuşu detay zinciri
// biriktirmeden gerçek listeye/köke döner.
const BROWSE_DETAIL_COLLECTIONS = new Set(['vehicle', 'listing', 'player', 'gallery']);

// Grup segmentlerini ('(tabs)' gibi) atlayıp gerçek yol segmentlerini verir.
function realSegments(segments: string[]): string[] {
  return segments.filter((s) => !(s.startsWith('(') && s.endsWith(')')));
}

// path '/vehicle/abc' → ['vehicle','abc']
function pathSegments(path: string): string[] {
  return path.replace(/^\//, '').split(/[/?#]/).filter(Boolean);
}

// Bir yolun tam olarak `/{koleksiyon}/{id}` biçiminde bir gezinme detayı olup
// olmadığını söyler. Alt-akışlar (/vehicle/repair/x, /purchase/x, /offer/x) buna
// girmez; onlar normal push ile açılır ve geri tuşu düzgün çalışır.
function isBrowseDetail(segs: string[]): boolean {
  return segs.length === 2 && BROWSE_DETAIL_COLLECTIONS.has(segs[0]);
}

// Tab-farkındalıklı akıllı gezinme. Bir gezinme detayındayken başka bir gezinme
// detayına geçişte replace; diğer tüm durumlarda push (normal davranış korunur).
export function useGo() {
  const router = useRouter();
  const segments = useSegments();
  return (path: string) => {
    const current = realSegments(segments as string[]);
    const target = pathSegments(path);
    const onBrowseDetail = isBrowseDetail(current);
    const toBrowseDetail = isBrowseDetail(target);
    if (onBrowseDetail && toBrowseDetail) {
      router.replace(path as any);
    } else {
      router.push(path as any);
    }
  };
}
