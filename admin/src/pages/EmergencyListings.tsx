import { useMemo, useState, type FormEvent } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { BodyDiagram, emptyBodyMap, randomBodyMap, toPaintedReplaced } from '../components/BodyDiagram';

const initial = { enabled: false, minIntervalMinutes: 20, maxIntervalMinutes: 90, dailyMaximum: 15, minDiscountPercent: 5, maxDiscountPercent: 35, declarationAccuracyPercent: 70, minValue: 1, maxValue: 5000000, brand: '', category: '', durationMinutes: 5, notifyPlayers: false, startTime: '', endTime: '', modelId: undefined as Id<'vehicleCatalog'> | undefined };
const labels: Record<string, string> = { minIntervalMinutes: 'Minimum aralık (dk)', maxIntervalMinutes: 'Maksimum aralık (dk)', dailyMaximum: 'Günlük maksimum', minDiscountPercent: 'Minimum indirim (%)', maxDiscountPercent: 'Maksimum indirim (%)', declarationAccuracyPercent: 'Doğru beyanlı ilan oranı (%)', minValue: 'Minimum piyasa değeri (₺)', maxValue: 'Maksimum piyasa değeri (₺)', durationMinutes: 'Yayın süresi (dk)' };

export function EmergencyListings() {
  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogPage = usePaginatedQuery(api.catalog.listPaged, { search: catalogSearch.trim() || undefined }, { initialNumItems: 80 });
  const catalog = catalogPage.results;
  const selectionPage = usePaginatedQuery(api.catalog.listSelectionPaged, {}, { initialNumItems: 250 });
  const selection = selectionPage.results;
  const brands = useMemo(() => [...new Set(selection.map(item => item.brand))].sort((a, b) => a.localeCompare(b, 'tr')), [selection]);
  const categories = useMemo(() => [...new Set(selection.map(item => item.category))].sort((a, b) => a.localeCompare(b, 'tr')), [selection]);
  const saved = useQuery(api.emergencyListings.getSettings);
  const create = useMutation(api.emergencyListings.create);
  const save = useMutation(api.emergencyListings.saveSettings);
  const [settings, setSettings] = useState<typeof initial | null>(null);
  const config = settings ?? (saved ? Object.fromEntries(Object.keys(initial).map(key => [key, saved[key as keyof typeof initial] ?? initial[key as keyof typeof initial]])) as typeof initial : initial);
  const modelOptions = useMemo(() => selection.filter(item => item.brand === config.brand && (!config.category || item.category === config.category)).sort((a, b) => a.model.localeCompare(b.model, 'tr')), [selection, config.brand, config.category]);
  const [modelId, setModelId] = useState('');
  const [year, setYear] = useState(2022), [mileage, setMileage] = useState(80000), [price, setPrice] = useState(500000);
  const [color, setColor] = useState('white');
  const [starts, setStarts] = useState(''), [duration, setDuration] = useState(5);
  const [description, setDescription] = useState('');
  const [claimDamage, setClaimDamage] = useState(0), [claimAirbag, setClaimAirbag] = useState('unknown');
  const [claimedBody, setClaimedBody] = useState(emptyBodyMap()), [actualBody, setActualBody] = useState(emptyBodyMap());
  const [condition, setCondition] = useState({ enginePercent: 75, transmissionPercent: 75, bodyPercent: 75, overallPercent: 75, damageRecord: 0, airbagStatus: 'original' as 'original' | 'repaired' | 'deployed', mileageVerified: true });
  const [notifications, setNotifications] = useState(false), [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [error, setError] = useState('');
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); } catch (e) { setError(e instanceof Error ? e.message : 'İşlem tamamlanamadı.'); } finally { setBusy(false); }
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    const startsAt = starts ? new Date(starts).getTime() : Date.now();
    void run(() => create({ modelId: modelId as Id<'vehicleCatalog'>, year, mileage, price, color, startsAt, endsAt: startsAt + duration * 60000, notifications, declaration: { description, bodyParts: claimedBody, damageRecordClaim: claimDamage, airbagClaim: claimAirbag }, condition: { ...condition, ...toPaintedReplaced(actualBody), paintedParts: Object.keys(actualBody).filter(key => actualBody[key] === 'painted'), localPaintedParts: Object.keys(actualBody).filter(key => actualBody[key] === 'local_paint') } }), 'Acil ilan oluşturuldu. Yayın zamanı geldiğinde ana sayfada görünecek.');
  }
  return <>
    <p className="muted">Ekspertiz, pazarlık ve rezervasyon yok. İlk başarılı satın alma işlemi aracı alır. Gerçek durum yalnızca satın alma sonrası açılır.</p>
    {error && <div role="alert" className="error card">{error}</div>}{message && <div role="status" className="ok card">{message}</div>}
    <form className="card form" onSubmit={submit}>
      <h2>Manuel Acil İlan</h2>
      <label>Katalogda ara<input value={catalogSearch} onChange={event => setCatalogSearch(event.target.value)} placeholder="Marka veya model" /></label>
      <label>Model<select required value={modelId} onChange={e => setModelId(e.target.value)}><option value="">Model seç</option>{catalog.map(m => <option value={m.id} key={m.id}>{m.brand} {m.model}</option>)}</select></label>
      {catalogPage.status === 'CanLoadMore' ? <button type="button" className="btn load-more" onClick={() => catalogPage.loadMore(80)}>Daha fazla model yükle</button> : null}
      <div className="row3">{[["Yıl", year, setYear], ["Kilometre", mileage, setMileage], ["Fiyat (₺)", price, setPrice]] .map(([label, value, setter]) => <label key={String(label)}>{String(label)}<input required type="number" value={Number(value)} onChange={e => (setter as (n: number) => void)(Number(e.target.value))} /></label>)}</div>
      <label>Renk<select value={color} onChange={e => setColor(e.target.value)}>{['white', 'graphite', 'blue', 'red', 'green'].map(c => <option key={c}>{c}</option>)}</select></label>
      <div className="row2"><label>Yayın başlangıcı (boş: hemen, yerel saat)<input type="datetime-local" value={starts} onChange={e => setStarts(e.target.value)} /></label><label>Süre (dk)<input required type="number" min="1" max="1440" value={duration} onChange={e => setDuration(Number(e.target.value))} /></label></div>
      <h3>Oyuncuya gösterilecek satıcı beyanı</h3>
      <label>Beyan<textarea required maxLength={2000} value={description} onChange={e => setDescription(e.target.value)} placeholder="Örn. Motor iyi, sol kapı boyalı; acil nakit ihtiyacı." /></label>
      <BodyDiagram value={claimedBody} onChange={setClaimedBody} onRandom={() => setClaimedBody(randomBodyMap())} />
      <label>Beyan edilen hasar (₺)<input type="number" min="0" value={claimDamage} onChange={e => setClaimDamage(Number(e.target.value))} /></label>
      <label>Airbag beyanı<select value={claimAirbag} onChange={e => setClaimAirbag(e.target.value)}>{['unknown', 'original', 'repaired', 'deployed'].map(v => <option key={v}>{v}</option>)}</select></label>
      <h3>Gerçek durum — satın almadan önce gizli</h3>
      {(['enginePercent', 'transmissionPercent', 'bodyPercent', 'overallPercent', 'damageRecord'] as const).map((key, index) => <label key={key}>{['Motor %', 'Şanzıman %', 'Gövde %', 'Genel %', 'Gerçek hasar kaydı (₺)'][index]}<input required type="number" min="0" max={key === 'damageRecord' ? 1e12 : 100} value={condition[key]} onChange={e => setCondition({ ...condition, [key]: Number(e.target.value) })} /></label>)}
      <BodyDiagram value={actualBody} onChange={setActualBody} onRandom={() => setActualBody(randomBodyMap())} />
      <label>Gerçek airbag<select value={condition.airbagStatus} onChange={e => setCondition({ ...condition, airbagStatus: e.target.value as typeof condition.airbagStatus })}>{['original', 'repaired', 'deployed'].map(v => <option key={v}>{v}</option>)}</select></label>
      <label className="checkline"><input type="checkbox" checked={condition.mileageVerified} onChange={e => setCondition({ ...condition, mileageVerified: e.target.checked })} />KM doğrulanmış</label>
      <label className="checkline"><input type="checkbox" checked={notifications} onChange={e => setNotifications(e.target.checked)} />Yayınlandığında oyunculara bildir</label>
      <button className="btn primary" disabled={busy || !modelId}>Acil İlan Oluştur</button>
    </form>
    <form className="card form" onSubmit={e => { e.preventDefault(); const { modelId: selectedModelId, ...otherSettings } = config; void run(() => save({ settings: selectedModelId ? { ...otherSettings, modelId: selectedModelId } : otherSettings }), 'Otomatik üretim ayarları kaydedildi.'); }}>
      <h2>Otomatik üretim</h2>
      <p className="hint">Günlük limit Türkiye saatine göre hesaplanır. Aralıklar en fazla bir dakikalık zamanlayıcı gecikmesiyle uygulanır.</p>
      {(['enabled', 'notifyPlayers'] as const).map(key => <label className="checkline" key={key}><input type="checkbox" checked={config[key]} onChange={e => setSettings({ ...config, [key]: e.target.checked })} />{key === 'enabled' ? 'Otomatik üretim aktif' : 'Otomatik ilanlarda bildirim gönder'}</label>)}
      <div className="row2">
        <label>Başlangıç saati (Türkiye)<input type="time" value={config.startTime ?? ''} onChange={e => setSettings({ ...config, startTime: e.target.value })} /></label>
        <label>Bitiş saati (Türkiye)<input type="time" value={config.endTime ?? ''} onChange={e => setSettings({ ...config, endTime: e.target.value })} /></label>
      </div>
      <p className="hint">İkisi de boşsa gün boyu üretim yapılır. Örneğin 10:00–22:00; 22:00–02:00 gece yarısını aşar. Saat aralığı dışındaki mevcut ilanlar süreleri dolana kadar yayında kalır.</p>
      {Object.entries(labels).map(([key, label]) => <label key={key}>{label}<input required type="number" value={config[key as keyof typeof config] as number} onChange={e => setSettings({ ...config, [key]: Number(e.target.value) })} /></label>)}
      <label>Kategori filtresi<select value={config.category} disabled={selectionPage.status === 'LoadingFirstPage'} onChange={e => setSettings({ ...config, category: e.target.value, modelId: undefined })}><option value="">Tümü</option>{config.category && !categories.includes(config.category) ? <option value={config.category}>{config.category} (kayıtlı seçim)</option> : null}{categories.map(c => <option key={c}>{c}</option>)}</select></label>
      <div className="row2">
        <label>Marka<select value={config.brand} disabled={selectionPage.status === 'LoadingFirstPage'} onChange={e => setSettings({ ...config, brand: e.target.value, modelId: undefined })}><option value="">Tüm markalar</option>{config.brand && !brands.includes(config.brand) ? <option value={config.brand}>{config.brand} (kayıtlı seçim)</option> : null}{brands.map(brand => <option key={brand} value={brand}>{brand}</option>)}</select></label>
        <label>Model<select value={config.modelId ?? ''} disabled={!config.brand || selectionPage.status === 'LoadingFirstPage'} onChange={e => setSettings({ ...config, modelId: e.target.value ? e.target.value as Id<'vehicleCatalog'> : undefined })}><option value="">Tüm modeller</option>{config.modelId && !modelOptions.some(model => model.id === config.modelId) ? <option value={config.modelId}>Seçili model (henüz yüklenmedi)</option> : null}{modelOptions.map(model => <option key={model.id} value={model.id}>{model.model}</option>)}</select></label>
      </div>
      {selectionPage.status === 'CanLoadMore' ? <button type="button" className="btn load-more" onClick={() => selectionPage.loadMore(250)}>Daha fazla marka ve model yükle</button> : null}
      {selectionPage.status === 'LoadingMore' ? <p className="hint">Diğer marka ve modeller yükleniyor…</p> : null}
      <p className="hint">Marka seçilmezse tüm katalog kullanılır. Model seçilmezse seçilen markanın uygun modelleri arasından rastgele ilan oluşturulur.</p>
      <p className="hint">Son işlem: {saved?.lastResult || 'Henüz çalışmadı'} · Son sayaç günü: {saved?.dayKey || '—'} · Üretilen: {saved?.generatedToday ?? 0}</p>
      <button className="btn primary" disabled={busy || !saved}>Ayarları Kaydet</button>
    </form>
  </>;
}
