import { useGLTF } from '@react-three/drei/native';

// 3D model belleği (#4): useGLTF yüklenen glb'leri süresiz önbellekte tutar. Uzun bir
// oturumda çok sayıda FARKLI araç gezilirse GPU belleği (geometri + doku) birikir ve
// zayıf cihazlarda çökebilir. Burada basit bir LRU tavanı uygulanır: aynı anda bellekte
// en fazla MAX_CACHED farklı model tutulur; sınır aşılınca EKRANDA OLMAYAN (refCount=0)
// en eski modeller useGLTF.clear ile bellekten düşürülür. Ekranda olan model asla silinmez.

const MAX_CACHED = 5;
const order: string[] = []; // en eskiden yeniye kullanım sırası
const refCount = new Map<string, number>();

export function acquireModel(url: string) {
  refCount.set(url, (refCount.get(url) ?? 0) + 1);
  const existing = order.indexOf(url);
  if (existing >= 0) order.splice(existing, 1);
  order.push(url);
}

export function releaseModel(url: string) {
  const next = (refCount.get(url) ?? 1) - 1;
  if (next <= 0) refCount.delete(url);
  else refCount.set(url, next);
  evict();
}

function evict() {
  while (order.length > MAX_CACHED) {
    const idx = order.findIndex((u) => (refCount.get(u) ?? 0) === 0);
    if (idx === -1) break; // kalanların hepsi ekranda kullanılıyor — dokunma
    const [url] = order.splice(idx, 1);
    try {
      useGLTF.clear(url);
    } catch {
      // clear başarısızsa sessizce geç — render etkilenmez
    }
  }
}
