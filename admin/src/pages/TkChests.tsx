import { useEffect, useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { CHEST_DEFAULTS, CHEST_TIERS, type ChestTier } from '../../../shared/tkChests';
import { MAX_RECOMMENDED_CHEST_ENTRIES } from '../../../shared/tkChestRecommendations';

type Template = { minYear: number; maxYear: number; minMileage: number; maxMileage: number;
  minCondition: number; maxCondition: number };
type Entry = { catalogId: Id<'vehicleCatalog'>; brand: string; model: string; marketValue: number;
  minMarketValue: number; maxMarketValue: number; expectedMarketValue: number; weight: number;
  availableYears: number[]; yearValues: Array<{ year: number; marketValue: number }>; template: Template };

function currentValues(entry: Entry) {
  const values = entry.yearValues.length ? entry.yearValues
    .filter(row => row.year >= entry.template.minYear && row.year <= entry.template.maxYear)
    .map(row => row.marketValue) : [entry.marketValue];
  if (!values.length) return null;
  return { minimum: Math.min(...values), maximum: Math.max(...values),
    average: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) };
}

export function TkChests() {
  const [tier, setTier] = useState<ChestTier>('city');
  const [search, setSearch] = useState('');
  const settings = useQuery(api.tkChests.adminSettings, {});
  const recommendations = useQuery(api.tkChests.adminRecommendedPools, {});
  const catalog = usePaginatedQuery(api.tkChests.adminCatalog, { search: search.trim() || undefined }, { initialNumItems: 60 });
  const opens = usePaginatedQuery(api.tkChests.adminOpens, { tier }, { initialNumItems: 20 });
  const save = useMutation(api.tkChests.saveSettings);
  const [price, setPrice] = useState(50);
  const [published, setPublished] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [simulation, setSimulation] = useState<{ average: number; samples: number } | null>(null);
  const selected = settings?.find(row => row.tier === tier);
  const recommended = recommendations?.find(row => row.tier === tier);

  useEffect(() => {
    const row = settings?.find(item => item.tier === tier);
    setPrice(row?.price ?? CHEST_DEFAULTS[tier].price);
    setPublished(row?.published ?? false);
    setEntries(row?.entries ?? []);
    setMessage('');
    setSimulation(null);
  }, [tier, selected?.version]);

  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  const valuedEntries = entries.map(entry => ({ entry, values: currentValues(entry) }));
  const valueSummary = entries.length && total > 0 && valuedEntries.every(row => row.values) ? {
    minimum: Math.min(...valuedEntries.map(row => row.values!.minimum)),
    maximum: Math.max(...valuedEntries.map(row => row.values!.maximum)),
    average: Math.round(valuedEntries.reduce((sum, row) => sum + row.values!.average * row.entry.weight, 0) / total),
  } : null;
  const updateTemplate = (catalogId: Id<'vehicleCatalog'>, field: keyof Template, value: number) => {
    setEntries(current => current.map(entry => entry.catalogId === catalogId
      ? { ...entry, template: { ...entry.template, [field]: value } } : entry));
  };
  const saveSettings = async () => {
    setBusy(true); setMessage('');
    try {
      const version = await save({ tier, price, published,
        entries: entries.map(({ catalogId, weight, template }) => ({ catalogId, weight, template })) });
      setMessage(`Kaydedildi · sürüm ${version}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ayar kaydedilemedi.');
    } finally { setBusy(false); }
  };
  const simulate = () => {
    if (!entries.length || total <= 0) return;
    let value = 0;
    for (let attempt = 0; attempt < 10_000; attempt += 1) {
      let roll = Math.floor(Math.random() * total);
      for (const entry of entries) {
        roll -= entry.weight;
        if (roll < 0) { value += currentValues(entry)?.average ?? 0; break; }
      }
    }
    setSimulation({ average: Math.round(value / 10_000), samples: 10_000 });
  };

  return <div className="tk-chests-page">
    <div className="card" style={{ padding: 20 }}>
      <h2>TK Sandıkları</h2>
      <p className="muted">Her sandık bir araç verir. Yayına almak için araç yüzdelerinin toplamı %100 olmalıdır.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '18px 0' }}>
        {CHEST_TIERS.map(key => <button key={key} type="button" className={'btn ' + (tier === key ? 'primary' : '')} onClick={() => setTier(key)}>
          {CHEST_DEFAULTS[key].name} · {settings?.find(row => row.tier === key)?.price ?? CHEST_DEFAULTS[key].price} TK
        </button>)}
      </div>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>Fiyat (TK)<br /><input type="number" min={1} max={100000} step={1} value={price} onChange={event => setPrice(Number(event.target.value))} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} /> Oyunculara açık</label>
        <strong style={{ color: total === 10000 ? '#128466' : '#bb7136' }}>Toplam %{(total / 100).toLocaleString('tr-TR')} · {entries.length} araç</strong>
      </div>
      <p className="muted">Aktif sürüm: {selected?.version ?? 0} · {selected?.opened ?? 0} açılış · {(selected?.spentTokens ?? 0).toLocaleString('tr-TR')} TK harcandı. Kaydettiğinde yeni sürüm oluşur; eski sandık sonuçları değişmez.</p>
    </div>

    <div className="card" style={{ padding: 20 }}>
      <h3>Sandıktaki araçlar ve çıkma olasılıkları</h3>
      <p className="muted">Önerilen havuz: Şehir &lt;1,5 milyon ₺; Garaj 1,5–3,5 milyon ₺; Prestij 3,5 milyon–20 milyon ₺ altı. Klasikler ve 20 milyon ₺ ve üzeri modeller dışarıda kalır. Diğer araç türleri fiyatına göre dağıtılır.</p>
      <button className="btn" type="button" disabled={busy || recommended?.status !== 'ready'}
        onClick={() => { setEntries(recommended!.entries); setSimulation(null);
          setMessage(`${recommended!.entries.length} modellik öneri editöre yüklendi. Kaydetmeden canlı sandık değişmez; kaydetmeden önce Oyunculara açık seçimini kontrol et.`); }}>
        {recommended?.status === 'ready' ? `Önerilen ${recommended.entries.length} modeli taslağa yükle` : 'Öneri için uygun araçlar hazırlanıyor'}
      </button>
      <p className="muted">Editöre yüklemek yayına almaz. Fotoğrafı veya 3D dosyası eksik modeller öneriye girmez; kaydetmeden önce oranları, fiyatı ve yayın durumunu kontrol et.</p>
      {!entries.length ? <p className="muted">Henüz araç eklenmedi.</p> : entries.map(entry => <div key={entry.catalogId} className="tk-chest-entry">
        <div className="tk-chest-row">
          <div><strong>{entry.brand} {entry.model}</strong><small>{currentValues(entry)
            ? `${currentValues(entry)!.minimum.toLocaleString('tr-TR')}–${currentValues(entry)!.maximum.toLocaleString('tr-TR')} ₺ olası değer`
            : 'Seçilen yıl aralığında fiyat bulunamadı'}</small></div>
          <label>Olasılık %<input type="number" min={0.01} max={100} step={0.01} value={entry.weight / 100}
            onChange={event => setEntries(current => current.map(item => item.catalogId === entry.catalogId
              ? { ...item, weight: Math.round(Number(event.target.value) * 100) } : item))} /></label>
          <button className="btn" type="button" onClick={() => setEntries(current => current.filter(item => item.catalogId !== entry.catalogId))}>Kaldır</button>
        </div>
        <details className="tk-chest-template"><summary>Ödül aracının yıl, kilometre ve kondisyonu</summary>
          <div className="tk-chest-template-grid">
            {([['minYear', 'En eski yıl', 1900, 2100], ['maxYear', 'En yeni yıl', 1900, 2100],
              ['minMileage', 'En az km', 0, 1000000], ['maxMileage', 'En çok km', 0, 1000000],
              ['minCondition', 'En düşük kondisyon %', 45, 98], ['maxCondition', 'En yüksek kondisyon %', 45, 98]] as const)
              .map(([field, label, min, max]) => <label key={field}>{label}<input type="number" min={min} max={max} step={1}
                value={entry.template[field]} onChange={event => updateTemplate(entry.catalogId, field, Number(event.target.value))} /></label>)}
          </div>
          {entry.yearValues.length ? <small>Katalogdaki fiyatlı yıllar: {entry.availableYears.slice().sort((a, b) => a - b).join(', ')}</small>
            : <small>Bu modelde yıllara özel fiyat yok; seçilen her yıl için temel katalog değeri kullanılır.</small>}
        </details>
      </div>)}
      {valueSummary ? <p className="muted" role="status">Olası en düşük–yüksek araç değeri: {valueSummary.minimum.toLocaleString('tr-TR')}–{valueSummary.maximum.toLocaleString('tr-TR')} ₺. Ağırlıklı ortalama: {valueSummary.average.toLocaleString('tr-TR')} ₺. Bu hesap, yılların eşit seçildiği mevcut sunucu kuralını kullanır; TK bedeliyle doğrudan karşılaştırılamaz.</p> : null}
      <div style={{ marginTop: 20, display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn" type="button" disabled={!entries.length} onClick={simulate}>10.000 deneme simüle et</button>
        <button className="btn primary" type="button" disabled={busy || (published && total !== 10000)} onClick={() => void saveSettings()}>{busy ? 'Kaydediliyor…' : published ? 'Kaydet ve yayımla' : 'Taslağı kaydet'}</button>
        {message ? <span role="status">{message}</span> : null}
      </div>
      {simulation ? <p className="muted" role="status">{simulation.samples.toLocaleString('tr-TR')} örnek açılışta ortalama araç değeri: {simulation.average.toLocaleString('tr-TR')} ₺. Bu bir önizlemedir; gerçek jeton veya araç oluşturmaz.</p> : null}
    </div>

    <div className="card" style={{ padding: 20 }}>
      <h3>Katalogdan araç ekle</h3>
      <p className="muted">Katalogdaki modelleri ara. Fotoğrafı ve 3D modeli hazır olan, seçili fiyat sınıfına uygun bütün araç türleri eklenebilir.</p>
      <input aria-label="Katalogda ara" placeholder="Marka veya model ara" value={search} onChange={event => setSearch(event.target.value)} style={{ width: '100%', marginBottom: 16 }} />
      <div style={{ maxHeight: 440, overflowY: 'auto' }}>
        {catalog.results.map(car => <div key={car.id} className="tk-chest-row">
          <div><strong>{car.brand} {car.model}</strong><small>{car.minMarketValue.toLocaleString('tr-TR')}–{car.maxMarketValue.toLocaleString('tr-TR')} ₺ · {car.exclusionReason ?? (car.eligible ? `${CHEST_DEFAULTS[car.recommendedTier!].name} için uygun` : 'Fotoğraf veya 3D eksik')}</small></div>
          <button className="btn" type="button" disabled={!car.eligible || car.recommendedTier !== tier || entries.some(entry => entry.catalogId === car.id) || entries.length >= MAX_RECOMMENDED_CHEST_ENTRIES}
            onClick={() => setEntries(current => [...current, { catalogId: car.id, brand: car.brand, model: car.model,
              marketValue: car.marketValue, minMarketValue: car.minMarketValue, maxMarketValue: car.maxMarketValue,
              expectedMarketValue: car.expectedMarketValue, availableYears: car.availableYears, yearValues: car.yearValues,
              template: { minYear: Math.min(...car.availableYears), maxYear: Math.max(...car.availableYears),
                minMileage: 15000, maxMileage: 135000, minCondition: 45, maxCondition: 98 }, weight: 100 }])}>Ekle</button>
        </div>)}
      </div>
      {catalog.status === 'LoadingFirstPage' ? <p className="muted">Katalog yükleniyor…</p> : null}
      {catalog.status === 'Exhausted' && !catalog.results.length ? <p className="muted">Bu aramayla eşleşen model yok.</p> : null}
      {catalog.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => catalog.loadMore(60)}>Daha fazla model göster</button> : null}
    </div>
    <div className="card" style={{ padding: 20 }}>
      <h3>Son sandık açılışları</h3>
      {!opens.results.length ? <p className="muted">Bu sandık henüz açılmadı.</p> : opens.results.map(open => <div key={open.requestId} className="tk-chest-row">
        <div><strong>{open.player} · {open.brand} {open.model}</strong><small>{open.vehicleGameId} · sürüm {open.configVersion} · {new Date(open.openedAt).toLocaleString('tr-TR')}</small></div>
        <strong>{open.price} TK</strong>
      </div>)}
      {opens.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => opens.loadMore(20)}>Daha fazla göster</button> : null}
    </div>
    <style>{`.tk-chests-page{display:grid;gap:16px}.tk-chest-row{display:flex;align-items:center;gap:16px;justify-content:space-between;border-top:1px solid var(--line);padding:12px 0}.tk-chest-row div{flex:1;min-width:120px}.tk-chest-row small{display:block;color:var(--muted);margin-top:3px}.tk-chest-row input{width:94px;margin-left:6px}.tk-chest-template{padding:0 0 12px 12px}.tk-chest-template summary{cursor:pointer;color:var(--yellow);font-weight:700}.tk-chest-template-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0}.tk-chest-template-grid label{display:grid;gap:5px;font-size:12px}.tk-chest-template-grid input{width:100%}.tk-chest-template small{color:var(--muted)}.tk-chests-page input[type=number],.tk-chests-page input[aria-label]{padding:9px;border:1px solid var(--line);border-radius:6px;background:#101115;color:var(--ink)}@media(max-width:600px){.tk-chest-row{flex-wrap:wrap}.tk-chest-row div{flex-basis:100%}}`}</style>
  </div>;
}
