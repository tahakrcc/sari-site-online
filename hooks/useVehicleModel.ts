import { useEffect, useMemo, useState } from 'react';
import { useQueries, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { ensureLocalModel, retainLocalModel } from '@/lib/vehicleModelCache';
import { localAsset } from '@/lib/localAsset';

type ModelSource = { slug: string; url: string | null; updatedAt: number };

// Yalnız istenen slug'ın storage URL'ini ve sürümünü çeker. Uygulama açılışında
// model kataloğunun tamamını indirmez.
export function useModelUrl(slug: string | undefined): string | undefined {
  const model = useQuery(api.vehicleModels.getSource, slug ? { slug } : 'skip');
  return localAsset(model?.url ?? undefined);
}

// WebView viewers own the shared disk cache and bounded file bridge.
export function useStudioModelSource(slug: string | undefined) {
  return useModelUrl(slug);
}

export function useStudioModelSourceState(slug: string | undefined) {
  const model = useQuery(api.vehicleModels.getSource, slug ? { slug } : 'skip');
  return {
    url: localAsset(model?.url ?? undefined),
    isLoading: model === undefined,
    isUnavailable: model === null,
  };
}

function useModelSources(slugs: (string | undefined)[]): Map<string, ModelSource> {
  const uniqueSlugs = useMemo(
    () => [...new Set(slugs.filter((slug): slug is string => Boolean(slug)))],
    // Slug değerlerini içerik bazında sabitler; aynı liste yeni array ile gelse de
    // abonelikleri gereksiz yere kurup sökmez.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [slugs.filter(Boolean).join('|')],
  );
  const requests = useMemo(
    () => Object.fromEntries(uniqueSlugs.map((slug) => [slug, {
      query: api.vehicleModels.getSource,
      args: { slug },
    }])),
    [uniqueSlugs],
  );
  const results = useQueries(requests);
  return useMemo(() => {
    const entries: Array<[string, ModelSource]> = [];
    for (const slug of uniqueSlugs) {
      const value = results[slug];
      if (value && !(value instanceof Error)) entries.push([slug, value as ModelSource]);
    }
    return new Map(entries);
  }, [results, uniqueSlugs]);
}

// Yüklemeye hazır kaynak: native'de cache'lenmiş yerel dosya URI'si, web'de remote URL.
// Convex query + indirme Canvas DIŞINDA çözülür; r3f Canvas React context'i taşımaz,
// bu yüzden sonucu prop olarak Canvas'a veriyoruz.
export function useVehicleModelSource(slug: string | undefined): string | undefined {
  const model = useQuery(api.vehicleModels.getSource, slug ? { slug } : 'skip');
  const remoteUrl = localAsset(model?.url ?? undefined);
  const [source, setSource] = useState<string>();

  useEffect(() => {
    if (!slug || !remoteUrl || !model) { setSource(undefined); return; }
    let alive = true;
    const release = retainLocalModel(slug, model.updatedAt);
    ensureLocalModel(slug, remoteUrl, model.updatedAt)
      .then((uri) => { if (alive) setSource(uri); })
      .catch(() => { if (alive) setSource(remoteUrl); }); // indirme başarısızsa remote'a düş
    return () => { alive = false; release(); };
  }, [slug, remoteUrl, model]);

  return source;
}

// Birden çok slug için REMOTE (Convex) URL — indirme yapmaz. WebView tabanlı
// görüntüleyiciler (model-viewer / three.js HTML) glb'yi kendisi URL'den çeker.
export function useVehicleModelUrls(slugs: (string | undefined)[]): (string | undefined)[] {
  const models = useModelSources(slugs);
  return slugs.map((slug) => (slug ? localAsset(models.get(slug)?.url ?? undefined) : undefined));
}

// Birden çok slug için kaynak (tek Canvas'ta çoklu araç — ör. galeri vitrini).
// Tek Convex aboneliği kurar, her slug'ı ayrı cache'ler.
export function useVehicleModelSources(slugs: (string | undefined)[]): (string | undefined)[] {
  const models = useModelSources(slugs);
  const [sources, setSources] = useState<Record<string, string>>({});
  const key = slugs.filter(Boolean).join('|');

  useEffect(() => {
    let alive = true;
    const releases: Array<() => void> = [];
    slugs.forEach((slug) => {
      if (!slug) return;
      const model = models.get(slug);
      const url = localAsset(model?.url ?? undefined);
      if (!url || !model) return;
      releases.push(retainLocalModel(slug, model.updatedAt));
      ensureLocalModel(slug, url, model.updatedAt)
        .then((uri) => { if (alive) setSources((p) => (p[slug] === uri ? p : { ...p, [slug]: uri })); })
        .catch(() => { if (alive) setSources((p) => (p[slug] ? p : { ...p, [slug]: url })); });
    });
    return () => { alive = false; releases.forEach((release) => release()); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models, key]);

  return slugs.map((s) => (s ? sources[s] : undefined));
}
