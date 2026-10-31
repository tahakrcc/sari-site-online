import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

// Toplu rastgele ilan üreteci. İki mod:
//  - Toplam: bir sayı gir, katalogdan rastgele markalarla o kadar ilan üretilir.
//  - Marka/model dağılımı: marka için rastgele adet ve modeller için kesin adet birlikte girilir.
// Km, fiyat, renk ve gizli durum (boyalı/değişen parça, hasar kaydı, airbag) rastgeleleşir;
// görünür hasar beyanı ilana iliştirilir. Kayıtlı model fotoğrafları ilana eklenir.

const MAX = 200;

export function GenerateListings() {
  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogPage = usePaginatedQuery(
    api.catalog.listPaged,
    { search: catalogSearch.trim() || undefined },
    { initialNumItems: 100 },
  );
  const catalog = catalogPage.results;
  const generate = useMutation(api.admin.generateRandom);
  const resumeGeneration = useMutation(api.admin.resumeRandomGeneration);
  const cancelGeneration = useMutation(api.admin.cancelRandomGeneration);
  const purgeSystemListings = useMutation(api.admin.purgeSystemListings);
  const [purging, setPurging] = useState(false);

  const purge = async () => {
    if (purging) return;
    if (!window.confirm('TÜM sistem ilanları (ve bağlı teklif/favori/mesaj kayıtları) kalıcı olarak silinecek. Oyuncu ilanları ve araçlar korunur. Devam edilsin mi?')) return;
    setErr(''); setMsg(''); setPurging(true);
    try {
      const r = await purgeSystemListings({});
      setMsg(r.started ? 'Sistem ilanlarını temizleme işlemi başlatıldı ✓' : 'Temizlenecek sistem ilanı bulunamadı.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Silme başarısız.');
    } finally {
      setPurging(false);
    }
  };

  const brands = useMemo(() => {
    const map = new Map<string, Array<(NonNullable<typeof catalog>)[number]>>();
    for (const item of catalog) map.set(item.brand, [...(map.get(item.brand) ?? []), item]);
    return [...map.entries()]
      .map(([brand, models]) => ({ brand, models: models.sort((a, b) => a.model.localeCompare(b.model, 'tr')) }))
      .sort((a, b) => a.brand.localeCompare(b.brand, 'tr'));
  }, [catalog]);

  const [mode, setMode] = useState<'total' | 'distribution'>('total');
  const [total, setTotal] = useState(20);
  const [perBrand, setPerBrand] = useState<Record<string, number>>({});
  const [perModel, setPerModel] = useState<Record<string, number>>({});
  const [expandedBrands, setExpandedBrands] = useState<Set<string>>(new Set());
  const [brandBulkCounts, setBrandBulkCounts] = useState<Record<string, number>>({});
  const [allModelsCount, setAllModelsCount] = useState(0);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [jobId, setJobId] = useState<FunctionReturnType<typeof api.admin.generateRandom>['jobId']>();
  const generation = useQuery(api.admin.randomGenerationStatus, { jobId });

  const perBrandTotal = Object.values(perBrand).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const perModelTotal = Object.values(perModel).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const distributionTotal = perBrandTotal + perModelTotal;
  const setBrandCount = (brand: string, count: number) => setPerBrand((prev) => ({ ...prev, [brand]: count }));
  const setModelCount = (modelId: string, count: number) => setPerModel((prev) => ({ ...prev, [modelId]: count }));
  const toggleBrand = (brand: string) => setExpandedBrands((previous) => {
    const next = new Set(previous);
    if (next.has(brand)) next.delete(brand); else next.add(brand);
    return next;
  });
  const applyCountToBrandModels = (brand: string) => {
    const group = brands.find((item) => item.brand === brand);
    if (!group) return;
    const count = Math.max(0, Math.floor(Number(brandBulkCounts[brand]) || 0));
    setPerModel((previous) => ({
      ...previous,
      ...Object.fromEntries(group.models.map((model) => [String(model.id), count])),
    }));
  };
  const applyCountToAllModels = () => {
    const count = Math.max(0, Math.floor(Number(allModelsCount) || 0));
    setPerModel(Object.fromEntries(catalog.map((model) => [String(model.id), count])));
  };

  const run = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      let result: FunctionReturnType<typeof api.admin.generateRandom>;
      const idempotencyKey = `random-${Date.now()}-${crypto.randomUUID()}`;
      if (mode === 'total') {
        const count = Math.max(1, Math.min(MAX, Math.floor(Number(total) || 0)));
        result = await generate({ kind: 'vehicle-sale', count, idempotencyKey, batchSize: 10 });
      } else {
        const brandEntries = brands
          .map((b) => ({ brand: b.brand, count: Math.max(0, Math.floor(Number(perBrand[b.brand]) || 0)) }))
          .filter((e) => e.count > 0);
        const modelEntries = catalog
          .map((model) => ({ catalogId: model.id, count: Math.max(0, Math.floor(Number(perModel[String(model.id)]) || 0)) }))
          .filter((entry) => entry.count > 0);
        if (brandEntries.length === 0 && modelEntries.length === 0) {
          setErr('En az bir markaya veya modele adet gir.'); setBusy(false); return;
        }
        result = await generate({
          kind: 'vehicle-sale',
          idempotencyKey,
          batchSize: 10,
          perBrand: brandEntries.length ? brandEntries : undefined,
          perModel: modelEntries.length ? modelEntries : undefined,
        });
      }
      setJobId(result.jobId);
      setMsg(`${result.total} ilanlık üretim işi başlatıldı. İlanlar güvenli gruplar halinde eklenecek.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Üretim başarısız.');
    } finally {
      setBusy(false);
    }
  };

  if (catalogPage.status === 'LoadingFirstPage') return <p className="muted">Yükleniyor…</p>;
  if (brands.length === 0) {
    return (
      <section className="card form">
        <h2>Katalog boş</h2>
        <p className="muted">Rastgele üretim için önce <Link to="/models/new">Marka / Model & 3D Ekle</Link> ile katalog modeli ekleyin.</p>
      </section>
    );
  }

  return (
    <>
      <section className="card form">
        <h2>Üretim modu</h2>
        <div className="field"><label>Katalogda ara</label><input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Marka veya model" /></div>
        <div className="seg">
          <button className={'btn' + (mode === 'total' ? ' primary' : '')} onClick={() => setMode('total')}>Toplam (rastgele marka)</button>
          <button className={'btn' + (mode === 'distribution' ? ' primary' : '')} onClick={() => setMode('distribution')}>Marka ve model bazlı</button>
        </div>
        <p className="hint">Km, fiyat, renk ve hasar/boya her araçta rastgele. Kayıtlı model fotoğrafları ilana eklenir. Tek seferde en fazla {MAX} ilan.</p>
        {generation ? <div className="card" style={{ marginTop: 12 }}>
          <strong>Üretim: {generation.created}/{generation.total}</strong>
          {generation.failed > 0 ? <p className="error">{generation.failed} ilan oluşturulamadı{generation.lastError ? ` · Son hata: ${generation.lastError}` : ''}</p> : null}
          <p className="hint">Durum: {generation.status === 'queued' ? 'Sırada' : generation.status === 'running' ? 'Devam ediyor' : generation.status === 'completed' ? 'Tamamlandı' : 'İptal edildi'}</p>
          {(generation.status === 'queued' || generation.status === 'running') ? <div className="actions">
            <button className="btn" onClick={() => resumeGeneration({ jobId: generation.jobId })}>Devam ettir</button>
            <button className="btn danger" onClick={() => cancelGeneration({ jobId: generation.jobId })}>İptal et</button>
          </div> : null}
        </div> : null}
        {catalogPage.status === 'CanLoadMore' ? <button type="button" className="btn load-more" onClick={() => catalogPage.loadMore(100)}>Daha fazla katalog modeli yükle</button> : null}
      </section>

      {mode === 'total' ? (
        <section className="card form">
          <h2>Toplam adet</h2>
          <Field label={`Kaç ilan üretilsin? (1–${MAX})`}>
            <input type="number" min={1} max={MAX} value={total} onChange={(e) => setTotal(Number(e.target.value))} />
          </Field>
          <p className="hint">{brands.length} markadan rastgele seçilerek üretilir.</p>
        </section>
      ) : (
        <section className="card form">
          <h2>Marka ve model bazlı adet</h2>
          <p className="hint">Marka adedi, o markanın modellerinden rastgele üretir. Model adedi ise seçilen modelden kesin sayıda üretir. İkisi birlikte toplam adede eklenir.</p>
          <div className="row2" style={{ marginBottom: 16 }}>
            <Field label="Tüm modellere aynı adet">
              <input type="number" min={0} max={MAX} value={allModelsCount} onChange={(event) => setAllModelsCount(Number(event.target.value))} />
            </Field>
            <div style={{ display: 'flex', alignItems: 'flex-end' }}>
              <button className="btn" onClick={applyCountToAllModels}>Tüm modellere uygula</button>
            </div>
          </div>
          <table className="tbl">
            <thead><tr><th></th><th>Marka</th><th>Model sayısı</th><th>Rastgele model adedi</th><th>Kesin model toplamı</th></tr></thead>
            <tbody>
              {brands.map((b) => (
                <BrandRows
                  key={b.brand}
                  brand={b.brand}
                  models={b.models}
                  expanded={expandedBrands.has(b.brand)}
                  onToggle={() => toggleBrand(b.brand)}
                  brandCount={perBrand[b.brand] ?? 0}
                  onBrandCount={(count) => setBrandCount(b.brand, count)}
                  modelCounts={perModel}
                  onModelCount={setModelCount}
                  bulkCount={brandBulkCounts[b.brand] ?? 0}
                  onBulkCount={(count) => setBrandBulkCounts((previous) => ({ ...previous, [b.brand]: count }))}
                  onApplyBulk={() => applyCountToBrandModels(b.brand)}
                />
              ))}
            </tbody>
          </table>
          <p className="hint">Markalardan rastgele: <strong>{perBrandTotal}</strong> · Modellerden kesin: <strong>{perModelTotal}</strong> · Toplam: <strong>{distributionTotal}</strong> ilan (en fazla {MAX}).</p>
        </section>
      )}

      {err ? <div className="error card">{err}</div> : null}
      {msg ? <div className="ok card">{msg}</div> : null}
      <button className="btn primary big" disabled={busy || purging} onClick={run}>
        {busy ? 'Üretiliyor…' : mode === 'total' ? `${Math.max(1, Math.min(MAX, Number(total) || 0))} İlan Üret` : `${Math.min(MAX, distributionTotal)} İlan Üret`}
      </button>

      <section className="card form" style={{ marginTop: 24, borderColor: 'var(--danger, #c0392b)' }}>
        <h2>Sıfırlama</h2>
        <p className="hint">Tüm sistem ilanlarını (ve bağlı teklif/favori/mesaj kayıtlarını) kalıcı siler. Oyuncu ilanları ve araçlar korunur. Katalogu baştan üretmeden önce kullan.</p>
        <button className="btn danger" disabled={busy || purging} onClick={purge}>
          {purging ? 'Siliniyor…' : 'Tüm Sistem İlanlarını Sil'}
        </button>
      </section>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}

type CatalogModel = FunctionReturnType<typeof api.catalog.listPaged>['page'][number];

function BrandRows({
  brand,
  models,
  expanded,
  onToggle,
  brandCount,
  onBrandCount,
  modelCounts,
  onModelCount,
  bulkCount,
  onBulkCount,
  onApplyBulk,
}: {
  brand: string;
  models: CatalogModel[];
  expanded: boolean;
  onToggle: () => void;
  brandCount: number;
  onBrandCount: (count: number) => void;
  modelCounts: Record<string, number>;
  onModelCount: (modelId: string, count: number) => void;
  bulkCount: number;
  onBulkCount: (count: number) => void;
  onApplyBulk: () => void;
}) {
  const exactTotal = models.reduce((sum, model) => sum + (Number(modelCounts[String(model.id)]) || 0), 0);
  return (
    <>
      <tr>
        <td><button className="btn sm" onClick={onToggle} aria-label={`${brand} modellerini ${expanded ? 'kapat' : 'aç'}`}>{expanded ? '−' : '+'}</button></td>
        <td><strong>{brand}</strong></td>
        <td className="muted">{models.length}</td>
        <td style={{ width: 160 }}><input type="number" min={0} max={MAX} value={brandCount} onChange={(event) => onBrandCount(Number(event.target.value))} /></td>
        <td><strong>{exactTotal}</strong></td>
      </tr>
      {expanded ? (
        <tr>
          <td colSpan={5} style={{ padding: 16, background: 'var(--surface-2, rgba(255,255,255,.03))' }}>
            <div className="row2" style={{ marginBottom: 12 }}>
              <Field label={`${brand}: her modele aynı adet`}>
                <input type="number" min={0} max={MAX} value={bulkCount} onChange={(event) => onBulkCount(Number(event.target.value))} />
              </Field>
              <div style={{ display: 'flex', alignItems: 'flex-end' }}><button className="btn" onClick={onApplyBulk}>Bu markanın modellerine uygula</button></div>
            </div>
            <table className="tbl">
              <thead><tr><th>Model</th><th>Kesin adet</th></tr></thead>
              <tbody>{models.map((model) => (
                <tr key={model.id}>
                  <td>{model.model}</td>
                  <td style={{ width: 160 }}><input type="number" min={0} max={MAX} value={modelCounts[String(model.id)] ?? 0} onChange={(event) => onModelCount(String(model.id), Number(event.target.value))} /></td>
                </tr>
              ))}</tbody>
            </table>
          </td>
        </tr>
      ) : null}
    </>
  );
}
