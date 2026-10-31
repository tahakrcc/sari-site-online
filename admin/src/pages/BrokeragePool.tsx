import { useEffect, useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { makeFunctionReference, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type { BrokerageAdminApi } from '../../../shared/brokerageAdminApi';

const listVersions = makeFunctionReference<'query', FunctionArgs<BrokerageAdminApi['list']>, FunctionReturnType<BrokerageAdminApi['list']>>('brokerageAdmin:list');

export function BrokeragePool() {
  const catalogPage = usePaginatedQuery(api.brokerageSearchAdmin.candidateCatalogPaged, {}, { initialNumItems: 80 });
  const catalog = [...catalogPage.results].sort((a, b) => a.marketValue - b.marketValue);
  const contents = useQuery(listVersions, { kind: 'content', limit: 50 });
  const settings = useQuery(listVersions, { kind: 'settings', limit: 50 });
  const control = useQuery(api.brokerageSearchAdmin.getControl, {});
  const addCandidate = useMutation(api.brokerageSearchAdmin.addCandidate);
  const saveControl = useMutation(api.brokerageSearchAdmin.saveControl);
  const [catalogId, setCatalogId] = useState('');
  const [contentId, setContentId] = useState('');
  const [settingsId, setSettingsId] = useState('');
  const [year, setYear] = useState('');
  const [mileage, setMileage] = useState('60000');
  const [referenceValue, setReferenceValue] = useState('');
  const [candidateIds, setCandidateIds] = useState<Id<'brokerageCandidates'>[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  useEffect(() => { if (control) setCandidateIds(control.candidateIds); }, [control?.revision]);
  const availableContents = contents?.filter(row => row.status === 'published') ?? [];
  const availableSettings = settings?.filter(row => row.status === 'published') ?? [];
  const selectedCatalog = catalog.find(row => row.id === catalogId) ?? catalog[0];
  const selectedContent = availableContents.find(row => row.id === contentId) ?? availableContents[0];
  const selectedSettings = availableSettings.find(row => row.id === settingsId) ?? availableSettings[0];
  const chosenYear = year || String(selectedCatalog?.year ?? '');
  const chosenValue = referenceValue || String(selectedCatalog?.marketValue ?? '');
  const toPositive = (value: string) => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;

  async function createCandidate() {
    if (!selectedCatalog || !selectedContent) return;
    const yearNumber = toPositive(chosenYear), mileageNumber = Number(mileage), valueNumber = toPositive(chosenValue);
    if (!yearNumber || yearNumber < 1900 || yearNumber > 2100 || !Number.isSafeInteger(mileageNumber) || mileageNumber < 0 || !valueNumber) {
      setError('Yıl, kilometre veya piyasa değeri geçersiz.'); return;
    }
    setBusy(true); setError(''); setMessage('');
    try {
      const id = await addCandidate({
        catalogId: selectedCatalog.id, contentVersionId: selectedContent.id as Id<'brokerageContentVersions'>,
        vehicleType: selectedCatalog.vehicleType, condition: 'normal', weight: 1,
        claim: { brand: selectedCatalog.brand, model: selectedCatalog.model, year: yearNumber,
          mileage: mileageNumber, fuel: selectedCatalog.fuel, transmission: selectedCatalog.transmission, askingPrice: valueNumber },
        truth: { floorPrice: valueNumber, referenceValue: valueNumber, honesty: 60, patience: 60,
          trueMileage: mileageNumber, currentDamageClass: 'none', worstHistoricalDamageClass: 'none',
          hasTotalLossHistory: false, structuralCondition: 'intact', airbagCondition: 'intact',
          enginePercent: 90, transmissionPercent: 90, bodyPercent: 90,
          paintedParts: [], replacedParts: [], damagedParts: [], repairCost: 0 },
        pricing: { version: 'checked_margin_v1', askPositionBps: 5000, floorPositionBps: 5000 },
      });
      setCandidateIds(previous => [...previous, id]);
      setMessage(`${selectedCatalog.brand} ${selectedCatalog.model} havuza eklendi. Havuzu ayrıca kaydedin.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Aday eklenemedi.'); }
    finally { setBusy(false); }
  }

  async function updateControl(enabled: boolean) {
    if (!control || !selectedSettings) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await saveControl({ expectedRevision: control.revision, enabled, pauseNewSearches: false,
        settingsVersionId: selectedSettings.id as Id<'brokerageSettingsVersions'>, candidateIds });
      setMessage(enabled ? `Arama havuzu yayınlandı (r${result.revision}).` : `Yeni aramalar durduruldu (r${result.revision}).`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Havuz kaydedilemedi.'); }
    finally { setBusy(false); }
  }

  return <section className="card stack" aria-label="Simsarlık araç havuzu">
    <h3>Arama havuzu</h3>
    <p className="muted">Yayınlanmış konuşmayı ve piyasa değeri doğrulanmış bir otomobili seç. Bu form temiz, 60.000 km başlangıç durumu oluşturur; yıl, kilometre ve fiyatı kaydetmeden önce kontrol et.</p>
    <label>Araç modeli<select value={selectedCatalog?.id ?? ''} onChange={event => { setCatalogId(event.target.value); setYear(''); setReferenceValue(''); }}>
      {catalog.map(row => <option key={row.id} value={row.id}>{row.brand} {row.model} · {row.marketValue.toLocaleString('tr-TR')} ₺</option>)}
    </select></label>
    {catalogPage.status === 'CanLoadMore' && <button className="btn" disabled={busy} onClick={() => catalogPage.loadMore(80)}>Daha fazla model göster</button>}
    <label>Yayınlanmış konuşma<select value={selectedContent?.id ?? ''} onChange={event => setContentId(event.target.value)}>
      {availableContents.map(row => <option key={row.id} value={row.id}>{row.title} v{row.version}</option>)}
    </select></label>
    <div className="brokerage-fields">
      <label>Yıl<input type="number" value={chosenYear} onChange={event => setYear(event.target.value)} /></label>
      <label>Kilometre<input type="number" value={mileage} onChange={event => setMileage(event.target.value)} /></label>
      <label>Kontrol edilmiş piyasa değeri (₺)<input type="number" value={chosenValue} onChange={event => setReferenceValue(event.target.value)} /></label>
    </div>
    <button className="btn" disabled={busy || !selectedCatalog || !selectedContent} onClick={() => void createCandidate()}>Aracı havuza ekle</button>
    <p>{candidateIds.length} araç seçildi.</p>
    <label>Yayınlanmış süre ve yetenek ayarları<select value={selectedSettings?.id ?? ''} onChange={event => setSettingsId(event.target.value)}>
      {availableSettings.map(row => <option key={row.id} value={row.id}>{row.title} v{row.version}</option>)}
    </select></label>
    <div className="brokerage-actions">
      <button className="btn primary" disabled={busy || !selectedSettings || candidateIds.length === 0} onClick={() => {
        if (window.confirm(`${candidateIds.length} araçla yeni Simsarlık aramaları açılsın mı?`)) void updateControl(true);
      }}>Havuzu yayınla ve aramayı aç</button>
      {control?.enabled && <button className="btn" disabled={busy} onClick={() => void updateControl(false)}>Yeni aramaları durdur</button>}
    </div>
    {control && <small>Arama: {control.enabled && !control.pauseNewSearches ? 'açık' : 'kapalı'} · kayıtlı araç: {control.candidateIds.length}</small>}
    {message && <p className="ok" role="status">{message}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}
