import { useState, type FormEvent } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';

type Settings = {
  enabled: boolean; minimumAgeMinutes: number; purchaseProbabilityPercent: number;
  maximumAskPercent: number; dailyMaximum: number; dailyBudget: number; resaleDelayMinutes: number;
  affordableMarketValueLimit?: number; affordableExtraPercent?: number;
  directPurchaseEnabled: boolean; offerEnabled: boolean; offerMaximumAskPercent: number;
  offerProbabilityPercent: number; notifyOnOffer: boolean;
  dryRun: boolean; stageProbabilities: number[];
};

function editableSettings(settings: Settings): Settings {
  return {
    enabled: settings.enabled,
    minimumAgeMinutes: settings.minimumAgeMinutes,
    purchaseProbabilityPercent: settings.purchaseProbabilityPercent,
    maximumAskPercent: settings.maximumAskPercent,
    affordableMarketValueLimit: settings.affordableMarketValueLimit,
    affordableExtraPercent: settings.affordableExtraPercent,
    dailyMaximum: settings.dailyMaximum,
    dailyBudget: settings.dailyBudget,
    resaleDelayMinutes: settings.resaleDelayMinutes,
    directPurchaseEnabled: settings.directPurchaseEnabled,
    offerEnabled: settings.offerEnabled,
    offerMaximumAskPercent: settings.offerMaximumAskPercent,
    offerProbabilityPercent: settings.offerProbabilityPercent,
    notifyOnOffer: settings.notifyOnOffer,
    dryRun: settings.dryRun,
    stageProbabilities: [...settings.stageProbabilities],
  };
}

export function SystemBuyer() {
  const saved = useQuery(api.systemBuyer.getSettings, {});
  const decisionHistory = usePaginatedQuery(api.systemBuyer.decisionsPaged, {}, { initialNumItems: 30 });
  const decisions = decisionHistory.results;
  const manualReview = useQuery(api.systemBuyer.manualReview, {});
  const save = useMutation(api.systemBuyer.saveSettings);
  const [draft, setDraft] = useState<Settings | null>(null);
  const [numberDrafts, setNumberDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  if (!saved) return <p className="muted">Sistem Alıcısı ayarları yükleniyor…</p>;
  const settings: Settings = draft ?? saved;
  const set = (patch: Partial<Settings>) => setDraft({ ...editableSettings(settings), ...patch });
  const numberField = (key: 'maximumAskPercent' | 'affordableMarketValueLimit' | 'affordableExtraPercent' | 'dailyMaximum' | 'dailyBudget' | 'minimumAgeMinutes' | 'offerMaximumAskPercent' | 'offerProbabilityPercent', label: string, min: number, max: number) =>
    <label key={key}>{label}<input type="number" min={min} max={max} step="1" required value={numberDrafts[key] ?? String(settings[key] ?? '')}
      onChange={event => {
        const value = event.target.value;
        setNumberDrafts(current => ({ ...current, [key]: value }));
        if (value !== '' && Number.isSafeInteger(Number(value))) set({ [key]: Number(value) });
      }} /></label>;
  function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage(''); setError('');
    void save({ settings: editableSettings(settings) }).then(() => { setDraft(null); setNumberDrafts({}); setMessage('Ayarlar kaydedildi.'); })
      .catch(caught => setError(caught instanceof Error ? caught.message : 'Ayarlar kaydedilemedi.'))
      .finally(() => setBusy(false));
  }
  return <>
    <p className="muted">Yalnızca gerçek oyuncuların beklemiş, aktif ilanları değerlendirilir. Yönetici ve sistem ilanları alınmaz. Uygun fiyatlı ilanlar doğrudan alınabilir; daha yüksek fiyatlı ilanlara güvenli tutarda teklif gönderilebilir. Otomatik yeniden satış kapalıdır.</p>
    {message && <div className="ok card" role="status">{message}</div>}
    {error && <div className="error card" role="alert">{error}</div>}
    <form className="card form" onSubmit={submit}>
      <h2>Sistem Alıcısı ayarları</h2>
      <label className="checkline"><input type="checkbox" checked={settings.enabled} onChange={event => set({ enabled: event.target.checked })} />Sistem alıcısı açık</label>
      <label className="checkline"><input type="checkbox" checked={settings.dryRun} onChange={event => set({ dryRun: event.target.checked })} />Deneme modu (satın alma yapmaz)</label>
      <p className="muted">Önceden yayınlanmış aktif oyuncu ilanları da taranır. Eski ilanların ilk alım değerlendirmesi, tarama başladıktan en erken 30 dakika sonra yapılır. Önce deneme modunda kararları kontrol edin.</p>
      <label className="checkline"><input type="checkbox" checked={settings.directPurchaseEnabled} onChange={event => set({ directPurchaseEnabled: event.target.checked })} />Uygun fiyatlı ilanı doğrudan satın al</label>
      <div className="row2">
        {numberField('maximumAskPercent', 'Azami ilan fiyatı / piyasa değeri (%)', 1, 150)}
        {numberField('dailyMaximum', 'Günlük azami doğrudan alım / açık teklif', 0, 500)}
        {numberField('dailyBudget', 'Günlük azami harcama (₺; 0 = limitsiz)', 0, 1000000000)}
      </div>
      <div className="row2">
        {numberField('affordableMarketValueLimit', 'Düşük fiyatlı araç eşiği (₺; 0 = kapalı)', 0, 10000000)}
        {numberField('affordableExtraPercent', 'Bu araçlara ek alım yüzdesi (puan)', 0, 30)}
      </div>
      <p className="muted">Eşiğin altındaki araçlarda alım yüzdesi ek puan kadar artar, en fazla %150 olur. Doğrudan alımda ilan fiyatı bu yüzdeyle karşılaştırılır; araç durumu ve Sistem Pazarı’ndan geri alım sınırı yalnızca otomatik teklif tutarını etkiler.</p>
      <p className="muted">30, 45, 90 ve 180. dakikalarda her basamak bir kez denenir. 300. dakikadan sonra uygun ilan alınır. Açık teklifler doğrudan alım hakkını tüketmez; kabul edilen teklifler ayrıca gerçekleşir.</p>
      <div className="row2">{settings.stageProbabilities.map((value, index) =>
        <label key={index}>{[30, 45, 90, 180][index]}. dakika alım şansı (%)
          <input type="number" min="0" max="100" step="1" value={value} onChange={event => {
            const next = [...settings.stageProbabilities]; next[index] = Number(event.target.value);
            set({ stageProbabilities: next });
          }} /></label>)}</div>
      <h3>Oyuncuya otomatik teklif</h3>
      <label className="checkline"><input type="checkbox" checked={settings.offerEnabled} onChange={event => set({ offerEnabled: event.target.checked })} />Uygun ilanlara sistem teklifi gönder</label>
      <label className="checkline"><input type="checkbox" checked={settings.notifyOnOffer} onChange={event => set({ notifyOnOffer: event.target.checked })} />Teklifi oyuncuya bildir</label>
      <div className="row2">
        {numberField('minimumAgeMinutes', 'Tekliften önce bekleme (dakika)', 30, 10080)}
        {numberField('offerMaximumAskPercent', 'Teklif için azami ilan fiyatı / piyasa değeri (%)', settings.maximumAskPercent, 150)}
        {numberField('offerProbabilityPercent', 'Teklif verme olasılığı (%)', 0, 100)}
      </div>
      <p className="muted">Teklif, aracın durumuna göre hesaplanan güvenli alım tutarını aşmaz. İlan fiyatının en az %80'i kadar güvenli teklif verilemiyorsa teklif gönderilmez. Teklif 24 saat geçerlidir; satıcı kabul veya reddedebilir. Açık teklifler kendi adet sınırında ve belirlenmişse bütçede yer tutar.</p>
      <button className="btn primary" type="submit" disabled={busy}>{busy ? 'Kaydediliyor…' : 'Ayarları kaydet'}</button>
      <p className="muted">Kayıtlı sayaç: {saved.dayKey || '—'} · {saved.boughtToday} alım · {saved.spentToday.toLocaleString('tr-TR')} ₺ harcama · {saved.reservedCount} açık teklif · {saved.reservedBudget.toLocaleString('tr-TR')} ₺ ayrıldı</p>
    </form>
    <section className="card"><h2>Otomatik işlem yapılamayan ilanlar</h2>
      {!manualReview?.length ? <p className="muted">İncelenecek ilan yok.</p> :
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Satıcı</th><th>Araç</th><th>İlan fiyatı</th><th>Piyasa değeri</th><th>Sapma</th><th>Son karar</th><th>Son kontrol</th></tr></thead><tbody>
          {manualReview.map(item => <tr key={item.listingGameId}><td>{item.sellerUsername}</td><td title={item.listingGameId}>{item.vehicleTitle}</td>
            <td>{item.price.toLocaleString('tr-TR')} ₺</td><td>{item.marketValue.toLocaleString('tr-TR')} ₺</td>
            <td>{item.deviationPercent > 0 ? '+' : ''}{item.deviationPercent}%</td>
            <td>{item.reason}</td><td>{new Date(item.decidedAt).toLocaleString('tr-TR')}</td></tr>)}</tbody></table></div>}
    </section>
    <section className="card">
      <h2>Sistem teklifleri ve tüm kararlar</h2>
      {!decisions?.length ? <p className="muted">Henüz karar kaydı yok.</p> :
        <div style={{ overflowX: 'auto' }}><table><thead><tr><th>Zaman</th><th>Satıcı</th><th>Araç</th><th>Durum</th><th>İlan fiyatı</th><th>İlk teklif</th><th>Karşı teklif</th><th>Karşı teklif zamanı</th><th>Alım tutarı</th><th>Gerekçe</th></tr></thead><tbody>
          {decisions.map(item => <tr key={item.listingGameId}>
            <td>{new Date(item.decidedAt).toLocaleString('tr-TR')}</td><td>{item.sellerUsername}</td>
            <td title={item.listingGameId}>{item.vehicleTitle}</td>
            <td>{({ watching: 'İzleniyor', manual_review: 'İncelemede', skipped: 'Pas geçildi', offered: 'Teklif verildi', declined: 'Reddedildi', expired: 'Süresi doldu', bought: 'Satın alındı', listed: 'Yeniden listelendi' } as Record<string, string>)[item.status] ?? item.status}</td>
            <td>{item.askingPrice === undefined ? '—' : `${item.askingPrice.toLocaleString('tr-TR')} ₺${item.askingPriceIsSnapshot ? '' : ' (güncel)'}`}</td>
            <td>{item.initialOfferPrice !== undefined ? `${item.initialOfferPrice.toLocaleString('tr-TR')} ₺` : ['offered', 'declined', 'expired'].includes(item.status) && item.price !== undefined ? `${item.price.toLocaleString('tr-TR')} ₺` : '—'}</td>
            <td>{item.counterPrice !== undefined ? `${item.counterPrice.toLocaleString('tr-TR')} ₺` : '—'}</td>
            <td>{item.counteredAt !== undefined ? new Date(item.counteredAt).toLocaleString('tr-TR') : '—'}</td>
            <td>{item.status === 'bought' && item.price !== undefined ? `${item.price.toLocaleString('tr-TR')} ₺` : '—'}</td>
            <td>{item.reason}{item.resaleListingGameId ? ` · ${item.resaleListingGameId}` : ''}</td>
          </tr>)}</tbody></table></div>}
      {decisionHistory.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => decisionHistory.loadMore(30)}>Daha eski kayıtları göster</button> : null}
    </section>
  </>;
}
