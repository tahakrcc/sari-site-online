import { useEffect, useMemo, useState } from 'react';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { ensureLocalModel } from '@/lib/vehicleModelCache';
import { localAsset } from '@/lib/localAsset';

// slug → Convex storage URL. useQuery aynı argümanla tekilleştirir; birçok canvas
// çağırsa da tek abonelik olur.
export function useModelUrl(slug: string | undefined): string | undefined {
  const models = useQuery(api.vehicleModels.getAll);
  return useMemo(() => {
    if (!slug || !models) return undefined;
    return localAsset(models.find((m) => m.slug === slug)?.url ?? undefined);
  }, [models, slug]);
}

// Yüklemeye hazır kaynak: native'de cache'lenmiş yerel dosya URI'si, web'de remote URL.
// Convex query + indirme Canvas DIŞINDA çözülür; r3f Canvas React context'i taşımaz,
// bu yüzden sonucu prop olarak Canvas'a veriyoruz.
export function useVehicleModelSource(slug: string | undefined): string | undefined {
  const remoteUrl = useModelUrl(slug);
  const [source, setSource] = useState<string>();

  useEffect(() => {
    if (!slug || !remoteUrl) { setSource(undefined); return; }
    let alive = true;
    ensureLocalModel(slug, remoteUrl)
      .then((uri) => { if (alive) setSource(uri); })
      .catch(() => { if (alive) setSource(remoteUrl); }); // indirme başarısızsa remote'a düş
    return () => { alive = false; };
  }, [slug, remoteUrl]);

  return source;
}

// Birden çok slug için REMOTE (Convex) URL — indirme yapmaz. WebView tabanlı
// görüntüleyiciler (model-viewer / three.js HTML) glb'yi kendisi URL'den çeker.
export function useVehicleModelUrls(slugs: (string | undefined)[]): (string | undefined)[] {
  const models = useQuery(api.vehicleModels.getAll);
  const urlMap = useMemo(
    () => new Map((models ?? []).map((m) => [m.slug, localAsset(m.url) ?? undefined] as const)),
    [models],
  );
  return slugs.map((s) => (s ? urlMap.get(s) : undefined));
}

// Birden çok slug için kaynak (tek Canvas'ta çoklu araç — ör. galeri vitrini).
// Tek Convex aboneliği kurar, her slug'ı ayrı cache'ler.
export function useVehicleModelSources(slugs: (string | undefined)[]): (string | undefined)[] {
  const models = useQuery(api.vehicleModels.getAll);
  const urlMap = useMemo(
    () => new Map((models ?? []).map((m) => [m.slug, localAsset(m.url)] as const)),
    [models],
  );
  const [sources, setSources] = useState<Record<string, string>>({});
  const key = slugs.filter(Boolean).join('|');

  useEffect(() => {
    let alive = true;
    slugs.forEach((slug) => {
      if (!slug) return;
      const url = urlMap.get(slug);
      if (!url) return;
      ensureLocalModel(slug, url)
        .then((uri) => { if (alive) setSources((p) => (p[slug] === uri ? p : { ...p, [slug]: uri })); })
        .catch(() => { if (alive) setSources((p) => (p[slug] ? p : { ...p, [slug]: url })); });
    });
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [urlMap, key]);

  return slugs.map((s) => (s ? sources[s] : undefined));
}
