import { supports } from '../../shared/serverCapabilities';
import { useEffect, useState } from 'react';
import { useAction, useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { CHEST_DEFAULTS, CHEST_TIERS, type ChestTier } from '../../shared/tkChests';
import { MAX_RECOMMENDED_CHEST_ENTRIES } from '../../shared/tkChestRecommendations';
import { CHEST_BAND_COLORS, CHEST_BAND_LABELS, CHEST_BAND_WEIGHTS, CHEST_REWARD_BANDS, CHEST_VALUE_BANDS, chestRewardBand } from '../../shared/tkChestPolicy';
import { uploadBlobWithTimeout } from '../lib/upload';

type Template = { minYear: number; maxYear: number; minMileage: number; maxMileage: number;
  minCondition: number; maxCondition: number };
type Entry = { catalogId: Id<'vehicleCatalog'>; brand: string; model: string; marketValue: number;
  minMarketValue: number; maxMarketValue: number; expectedMarketValue: number; weight: number;
  availableYears: number[]; yearValues: Array<{ year: number; marketValue: number }>; template: Template };
const GARAGE_NAMES: Record<ChestTier, string> = { city: 'Çelik Garaj', garage: 'Safir Garaj', prestige: 'Ametist Garaj', legend: 'Efsane Garaj' };
const DEFAULT_COLORS: Record<ChestTier, string> = { city: '#B9965F', garage: '#8193A1', prestige: '#CAA04A', legend: '#E7B85C' };

function currentValues(entry: Entry, tier: ChestTier) {
  const band = chestRewardBand(tier, entry.marketValue);
  const values = entry.yearValues.length ? entry.yearValues
    .filter(row => row.year >= entry.template.minYear && row.year <= entry.template.maxYear
      && chestRewardBand(tier, row.marketValue) === band)
    .map(row => row.marketValue) : [entry.marketValue];
  if (!values.length) values.push(entry.marketValue);
  return { minimum: Math.min(...values), maximum: Math.max(...values),
    average: Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) };
}

export function TkChests() {
  const server = useQuery(api.releaseFeatures.publicState, {});
  const hasGarages = supports(server, 'mysteryGarages') && supports(server, 'chestOdds');
  const hasBonuses = supports(server, 'chestBonuses');
  const [mode, setMode] = useState<'chests' | 'garages'>('chests');
  const isGarage = hasGarages && mode === 'garages';
  const [tier, setTier] = useState<ChestTier>('city');
  const [search, setSearch] = useState('');
  const settings = useQuery(api.tkChests.adminSettings, {});
  const recommendations = useQuery(api.tkChests.adminRecommendedPools, {});
  const catalog = usePaginatedQuery(api.tkChests.adminCatalog, { search: search.trim() || undefined }, { initialNumItems: 60 });
  const save = useMutation(api.tkChests.saveSettings);
  const generateUploadUrl = useMutation(api.vehicleModels.adminGenerateUploadUrl);
  const verifyAdminImage = useAction(api.imageProcessing.verifyAdminImage);
  const [name, setName] = useState(CHEST_DEFAULTS.city.name);
  const [accentColor, setAccentColor] = useState(DEFAULT_COLORS.city);
  const [artworkStorageId, setArtworkStorageId] = useState<Id<'_storage'> | null | undefined>();
  const [openArtworkStorageId, setOpenArtworkStorageId] = useState<Id<'_storage'> | null | undefined>();
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null);
  const [openArtworkPreview, setOpenArtworkPreview] = useState<string | null>(null);
  const [price, setPrice] = useState(50);
  const [cashMin, setCashMin] = useState(25000);
  const [cashMax, setCashMax] = useState(75000);
  const [promotionChance, setPromotionChance] = useState(30);
  const garages = useQuery(api.tkChests.garages, hasGarages ? { admin: true } : 'skip');
  const saveGarage = useMutation(api.tkChests.saveGarage);
  const [garageId, setGarageId] = useState<Id<'tkGarages'> | undefined>();
  const opens = usePaginatedQuery(api.tkChests.adminOpens, isGarage && garageId ? { tier, garageId } : { tier }, { initialNumItems: 20 });
  const garageStats = useQuery(api.tkChests.adminGarageStats, isGarage && garageId ? { garageId } : 'skip');
  const garageDetail = useQuery(api.tkChests.adminGarage, isGarage && garageId ? { garageId } : 'skip');
  const [garageName, setGarageName] = useState('Gizemli Garaj');
  const [published, setPublished] = useState(false);
  const [guaranteeRules, setGuaranteeRules] = useState<Array<{ threshold: number; band: 'redOrYellow' | 'red' | 'yellow' }>>([{ threshold: 20, band: 'redOrYellow' }]);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [simulation, setSimulation] = useState<{ average: number; samples: number } | null>(null);
  const selected = settings?.find(row => row.tier === tier);
  const recommended = recommendations?.find(row => row.tier === tier);
  const unconfiguredTier = settings && CHEST_TIERS.find(key => !settings.find(row => row.tier === key)?.version);

  useEffect(() => () => { if (artworkPreview) URL.revokeObjectURL(artworkPreview); }, [artworkPreview]);
  useEffect(() => () => { if (openArtworkPreview) URL.revokeObjectURL(openArtworkPreview); }, [openArtworkPreview]);

  useEffect(() => {
    if (isGarage) return;
    const row = settings?.find(item => item.tier === tier);
    setName(row?.name ?? CHEST_DEFAULTS[tier].name);
    setAccentColor(row?.accentColor ?? DEFAULT_COLORS[tier]);
    setArtworkStorageId(undefined);
    setOpenArtworkStorageId(undefined);
    setArtworkPreview(null);
    setOpenArtworkPreview(null);
    setPrice(row?.price ?? CHEST_DEFAULTS[tier].price);
    setPublished(row?.published ?? false);
    setCashMin(row?.cashMin ?? 25000); setCashMax(row?.cashMax ?? 75000); setPromotionChance(row?.promotionChance ?? 30);
    setGuaranteeRules(row?.guaranteeRules ?? [{ threshold: 20, band: 'redOrYellow' }]);
    setEntries(row?.entries ?? []);
    setMessage('');
    setSimulation(null);
  }, [tier, selected?.version, garageId, isGarage]);

  useEffect(() => {
    if (!isGarage || !garageDetail || garageDetail._id !== garageId) return;
    setTier(garageDetail.tier); setGarageName(garageDetail.name); setPrice(garageDetail.price);
    setPublished(garageDetail.published); setGuaranteeRules(garageDetail.guaranteeRules);
    setEntries(garageDetail.entries.map(e => { const values = e.snapshot.yearsData?.map(y => y.marketValue) ?? [e.snapshot.baseMarketValue];
      return { catalogId: e.catalogId, brand: e.snapshot.brand, model: e.snapshot.model, weight: e.weight,
        marketValue: e.snapshot.baseMarketValue, minMarketValue: Math.min(...values), maxMarketValue: Math.max(...values),
        expectedMarketValue: values.reduce((a,b) => a+b,0)/values.length, availableYears: e.snapshot.yearsData?.map(y => y.year) ?? [e.template.minYear],
        yearValues: e.snapshot.yearsData ?? [], template: e.template }; }));
  }, [garageDetail, garageId, isGarage]);

  const total = entries.reduce((sum, entry) => sum + entry.weight, 0);
  const valuedEntries = entries.map(entry => ({ entry, values: currentValues(entry, tier) }));
  const bandTotals = Object.fromEntries(CHEST_REWARD_BANDS.map(band => [band,
    entries.reduce((sum, entry) => sum + (chestRewardBand(tier, entry.marketValue) === band ? entry.weight : 0), 0)])) as Record<(typeof CHEST_REWARD_BANDS)[number], number>;
  const valueSummary = entries.length && total > 0 && valuedEntries.every(row => row.values) ? {
    minimum: Math.min(...valuedEntries.map(row => row.values!.minimum)),
    maximum: Math.max(...valuedEntries.map(row => row.values!.maximum)),
    average: Math.round(valuedEntries.reduce((sum, row) => sum + row.values!.average * row.entry.weight, 0) / total),
  } : null;
  const updateTemplate = (catalogId: Id<'vehicleCatalog'>, field: keyof Template, value: number) => {
    setEntries(current => current.map(entry => entry.catalogId === catalogId
      ? { ...entry, template: { ...entry.template, [field]: value } } : entry));
  };
  const uploadArtwork = async (file: File | undefined, opened: boolean) => {
    if (!file) return;
    setBusy(true); setMessage('');
    try {
      if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type) || file.size > 5 * 1024 * 1024) {
        throw new Error('PNG, WebP veya JPEG görsel seçin (en fazla 5 MB).');
      }
      const { uploadUrl, token } = await generateUploadUrl({ purpose: 'tk_chest_artwork', targetKey: tier });
      const storageId = await uploadBlobWithTimeout(uploadUrl, file, file.type);
      await verifyAdminImage({ token, storageId, purpose: 'tk_chest_artwork', targetKey: tier });
      const preview = URL.createObjectURL(file);
      if (opened) { setOpenArtworkStorageId(storageId); setOpenArtworkPreview(preview); }
      else { setArtworkStorageId(storageId); setArtworkPreview(preview); }
      setMessage(`${opened ? 'Açık' : 'Kapalı'} sandık görseli yüklendi. Oyunda görünmesi için ayarları kaydet.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Görsel yüklenemedi.');
    } finally { setBusy(false); }
  };
  const saveSettings = async () => {
    if (isGarage || !server || !settings) return;
    setBusy(true); setMessage('');
    try {
      const version = await save({ tier, name, accentColor, artworkStorageId, openArtworkStorageId, price, published,
        ...(hasBonuses ? { guaranteeRules, cashMin, cashMax, promotionChance } : {}),
        entries: entries.map(({ catalogId, weight, template }) => ({ catalogId, weight, template })) });
      setMessage(`Kaydedildi · sürüm ${version}`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ayar kaydedilemedi.');
    } finally { setBusy(false); }
  };
  const resetArtwork = () => {
    setArtworkStorageId(undefined); setOpenArtworkStorageId(undefined);
    setArtworkPreview(null); setOpenArtworkPreview(null);
  };
  const newGarage = (nextTier: ChestTier = tier) => {
    setMode('garages'); setGarageId(undefined); setTier(nextTier);
    setGarageName(GARAGE_NAMES[nextTier]); setPrice(CHEST_DEFAULTS[nextTier].price);
    setPublished(false); setEntries([]); setGuaranteeRules([]);
    resetArtwork(); setMessage(''); setSimulation(null);
  };
  const saveGarageSettings = async () => {
    if (!isGarage || (garageId && garageDetail?._id !== garageId)) return;
    setBusy(true); setMessage('');
    try {
      const id = await saveGarage({ artworkStorageId, openArtworkStorageId, garageId, name: garageName, tier, price, published, guaranteeRules,
        entries: entries.map(({ catalogId, weight, template }) => ({ catalogId, weight, template })) });
      setGarageId(id); resetArtwork();
      setMessage(published ? 'Garaj kaydedildi ve mağazada yayımlandı.' : 'Garaj kaydedildi; satışa kapalı.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Garaj kaydedilemedi.'); }
    finally { setBusy(false); }
  };
  const garageInvalid = total !== 10000 || !entries.length || entries.some(e => !Number.isSafeInteger(e.weight) || e.weight < 1)
    || CHEST_REWARD_BANDS.some(band => bandTotals[band] === 0)
    || !Number.isSafeInteger(price) || price < 1 || price > 100000 || garageName.trim().length < 3 || garageName.length > 40
    || (!!garageId && garageDetail?._id !== garageId);
  const simulate = () => {
    if (!entries.length || total <= 0) return;
    let value = 0;
    for (let attempt = 0; attempt < 10_000; attempt += 1) {
      let roll = Math.floor(Math.random() * total);
      for (const entry of entries) {
        roll -= entry.weight;
        if (roll < 0) { value += currentValues(entry, tier).average; break; }
      }
    }
    setSimulation({ average: Math.round(value / 10_000), samples: 10_000 });
  };

  return <div className="tk-chests-page">
    <div className="card" style={{ padding: 20 }}>
      <h2>{hasGarages ? 'TK Sandıkları ve Gizemli Garajlar' : 'TK Sandıkları'}</h2>
      {hasGarages && <div style={{ display: 'flex', gap: 10 }}>
        <button type="button" className={'btn ' + (!isGarage ? 'primary' : '')} disabled={busy} onClick={() => { setMode('chests'); setGarageId(undefined); resetArtwork(); }}>Sandıklar</button>
        <button type="button" className={'btn ' + (isGarage ? 'primary' : '')} disabled={busy} onClick={() => { if (!isGarage) newGarage(); }}>Gizemli Garajlar</button>
      </div>}
      {isGarage && <div style={{ display: 'flex', gap: 12, marginTop: 16, flexWrap: 'wrap' }}>
        <select aria-label="Düzenlenecek garaj" disabled={busy} value={garageId ?? ''} onChange={event => {
          const row = garages?.find(g => g.id === event.target.value);
          if (!row) { newGarage(); return; }
          resetArtwork(); setGarageId(row.id); setTier(row.tier); setGarageName(row.name); setMessage(''); setSimulation(null);
        }}><option value="">Yeni garaj</option>{garages?.map(g => <option key={g.id} value={g.id}>{g.name} · {g.price} TK · {g.published ? 'Yayında' : 'Kapalı'}</option>)}</select>
        <button className="btn" type="button" disabled={busy} onClick={() => newGarage()}>+ Yeni garaj ekle</button>
      </div>}
      <p className="muted">Her sandık bir araç verir. Yayına almak için araç yüzdelerinin toplamı %100 olmalıdır.</p>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', margin: '18px 0' }}>
        {CHEST_TIERS.map(key => <button key={key} type="button" className={'btn ' + (tier === key ? 'primary' : '')} disabled={busy || (isGarage && !!garageId)} onClick={() => { if (isGarage) newGarage(key); else { setGarageId(undefined); setTier(key); } }}>
          {isGarage ? GARAGE_NAMES[key] : `${settings?.find(row => row.tier === key)?.name ?? CHEST_DEFAULTS[key].name} · ${settings?.find(row => row.tier === key)?.price ?? CHEST_DEFAULTS[key].price} TK`}
        </button>)}
        {!isGarage && unconfiguredTier ? <button type="button" className="btn" onClick={() => setTier(unconfiguredTier)}>
          + Yeni sandık oluştur
        </button> : null}
      </div>
      <div className="tk-chest-appearance" style={{ borderColor: accentColor }}>
        <div>
          <h3>{isGarage ? 'Garajın görünümü' : selected?.version ? 'Sandığın görünümü' : 'Yeni sandık oluştur'}</h3>
          <p className="muted">Adı, rengi ve kapalı/açık görselleri seç. Görseller önce yüklenir; kaydedince oyunculara uygulanır.</p>
          <div className="tk-chest-appearance-fields">
            <label>{isGarage ? 'Garaj adı' : 'Sandık adı'}<input type="text" maxLength={isGarage ? 40 : 32} value={isGarage ? garageName : name} onChange={event => isGarage ? setGarageName(event.target.value) : setName(event.target.value)} /></label>
            {!isGarage && <label>Vurgu rengi <span className="tk-chest-color"><input type="color" value={accentColor} onChange={event => setAccentColor(event.target.value)} /><input type="text" aria-label="Renk kodu" maxLength={7} value={accentColor} onChange={event => setAccentColor(event.target.value)} /></span></label>}
          </div>
        </div>
        <div className="tk-chest-artwork-fields">
          {([false, true] as const).map(opened => {
            const preview = opened
              ? openArtworkStorageId === null ? null : openArtworkPreview ?? (garageId ? garages?.find(g => g.id === garageId)?.openArtworkUrl : isGarage ? undefined : selected?.openArtworkUrl)
              : artworkStorageId === null ? null : artworkPreview ?? (garageId ? garages?.find(g => g.id === garageId)?.artworkUrl : isGarage ? undefined : selected?.artworkUrl);
            return <label key={String(opened)} className="tk-chest-artwork-field">
              <strong>{`${opened ? 'Açık' : 'Kapalı'} ${isGarage ? 'garaj' : 'sandık'} görseli`}</strong>
              {preview ? <img src={preview} alt={opened ? 'Açık sandık önizlemesi' : 'Kapalı sandık önizlemesi'} /> : <span className="muted">Oyundaki varsayılan görsel kullanılıyor.</span>}
              <input type="file" accept="image/png,image/webp,image/jpeg" disabled={busy} onChange={event => { void uploadArtwork(event.target.files?.[0], opened); event.target.value = ''; }} />
              {preview ? <button className="btn" type="button" disabled={busy} onClick={event => { event.preventDefault(); if (opened) { setOpenArtworkStorageId(null); setOpenArtworkPreview(null); } else { setArtworkStorageId(null); setArtworkPreview(null); } }}>Özel görseli kaldır</button> : null}
            </label>;
          })}
        </div>
      </div>
      <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'end' }}>
        <label>Fiyat (TK)<br /><input type="number" min={1} max={100000} step={1} value={price} onChange={event => setPrice(Number(event.target.value))} /></label>
        <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} /> Oyunculara açık</label>
        <strong style={{ color: total === 10000 ? '#128466' : '#bb7136' }}>Toplam %{(total / 100).toLocaleString('tr-TR')} · {entries.length} araç</strong>
      </div>
      <p className="muted">Aktif sürüm: {(isGarage ? garageDetail : selected)?.version ?? 0} · {(isGarage ? garageStats : selected)?.opened ?? 0} açılış · {((isGarage ? garageStats : selected)?.spentTokens ?? 0).toLocaleString('tr-TR')} TK harcandı. Kaydettiğinde yeni sürüm oluşur; eski sandık sonuçları değişmez.</p>
    </div>

    {hasBonuses && !isGarage && <div className="card" style={{ padding: 20 }}>
      <h3>Sandık ek ödülleri</h3><p>Her sandıktan araba ve oyun parası çıkar. Öne çıkarma hakkı ayrıca seçilir.</p>
      <label>En az para <input type="number" value={cashMin} min={1} onChange={e => setCashMin(Number(e.target.value))} /></label>
      <label>En çok para <input type="number" value={cashMax} min={cashMin} onChange={e => setCashMax(Number(e.target.value))} /></label>
      <label>1 öne çıkarma hakkı olasılığı (%) <input type="number" value={promotionChance} min={0} max={100} onChange={e => setPromotionChance(Number(e.target.value))} /></label>
      <p className="muted">10.000 açılışta beklenen oyun parası: {((cashMin + cashMax) / 2 * 10000).toLocaleString('tr-TR')}. Beklenen öne çıkarma: {(promotionChance * 100).toLocaleString('tr-TR')} hak.</p>
    </div>}
    {isGarage && <div className="card" style={{ padding: 20 }}>
      <h3>Garaj ayarları</h3>
      <p>Garaj yalnızca araç verir. Yukarıdan adını, TK fiyatını ve yayın durumunu belirle; aşağıdaki katalogdan çıkabilecek araçları seç ve olasılıklarını ayarla.</p>
      <p className="muted">Görsel yüklemezsen seçtiğin Çelik, Safir, Ametist veya Efsane tasarımı ve kapı animasyonu kullanılır. Aynı tasarımla birden fazla garaj ekleyebilirsin. Yeni garaj satışa kapalı başlar.</p>
      <p className="muted">Kaydetmek için dört renk grubunda da araç bulunmalı ve olasılıkların toplamı %100 olmalı. Mevcut garajın sınıfı değiştirilemez; farklı sınıf için yeni garaj ekle.</p>
      <button type="button" className="btn primary" disabled={busy || garageInvalid} onClick={() => void saveGarageSettings()}>{busy ? 'Kaydediliyor…' : published ? 'Garajı kaydet ve yayımla' : 'Garajı kaydet'}</button>
      {message && <p role="status">{message}</p>}
    </div>}
    {(hasBonuses || isGarage) && <div className="card" style={{ padding: 20 }}>
      <h3>Hesaba özel sandık garantileri</h3>
      <p className="muted">Sayaç her oyuncu ve sandık türü için ayrıdır. Uygun renk çıkınca ilgili sayaç sıfırlanır. Eşiğe yaklaştıkça çıkma olasılığı artar; eşikte ödül garanti edilir. Bu bilgi sandık ekranı açılırken ayrıca sorgulanmaz.</p>
      {guaranteeRules.map((rule, index) => <div className="tk-chest-row" key={`${rule.band}-${index}`}>
        <label>En geç kaçıncı açılış?<input type="number" min={2} max={1000} step={1} value={rule.threshold}
          onChange={event => setGuaranteeRules(current => current.map((item, i) => i === index ? { ...item, threshold: Number(event.target.value) } : item))} /></label>
        <select value={rule.band} onChange={event => setGuaranteeRules(current => current.map((item, i) => i === index ? { ...item, band: event.target.value as typeof item.band } : item))}>
          <option value="redOrYellow">Kırmızı veya sarı</option><option value="red">Kırmızı</option><option value="yellow">Sarı</option>
        </select>
        <button className="btn" type="button" onClick={() => setGuaranteeRules(current => current.filter((_, i) => i !== index))}>Kaldır</button>
      </div>)}
      <button className="btn" type="button" disabled={guaranteeRules.length >= 3} onClick={() => setGuaranteeRules(current => [...current, { threshold: 30,
        band: (['redOrYellow', 'red', 'yellow'] as const).find(band => !current.some(rule => rule.band === band)) ?? 'yellow' }])}>Garanti kuralı ekle</button>
      <p className="muted">Kuralları sandık için “Sandığı kaydet”, garaj için “Garajı kaydet” ile uygula. Boş bırakılırsa garanti kapatılır. Kırmızı ve sarı garantisi aynı açılışa denk gelirse sarı önceliklidir; kırmızı garantisi sonraki açılışa taşınır.</p>
    </div>}

    <div className="card" style={{ padding: 20 }}>
      <h3>{isGarage ? 'Garajdan çıkabilecek araçlar ve olasılıkları' : 'Sandıktaki araçlar ve çıkma olasılıkları'}</h3>
      <p className="muted">Modelin temel piyasa değerine göre sınırlar: Şehir {CHEST_VALUE_BANDS.city.min.toLocaleString('tr-TR')}–{CHEST_VALUE_BANDS.city.yellow.toLocaleString('tr-TR')} ₺; Garaj {CHEST_VALUE_BANDS.garage.min.toLocaleString('tr-TR')}–{CHEST_VALUE_BANDS.garage.yellow.toLocaleString('tr-TR')} ₺; Prestij {CHEST_VALUE_BANDS.prestige.min.toLocaleString('tr-TR')}–{CHEST_VALUE_BANDS.prestige.yellow.toLocaleString('tr-TR')} ₺; Efsane {CHEST_VALUE_BANDS.legend.min.toLocaleString('tr-TR')}–{CHEST_VALUE_BANDS.legend.yellow.toLocaleString('tr-TR')} ₺. {isGarage ? 'Aynı model farklı garajlarda kullanılabilir.' : 'Aynı model yalnızca bir sandıkta bulunabilir.'}</p>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginBottom: 12 }} role="status">
        {CHEST_REWARD_BANDS.map(band => <strong key={band} style={{ color: CHEST_BAND_COLORS[band] }}>
          {CHEST_BAND_LABELS[band]} %{(bandTotals[band] / 100).toLocaleString('tr-TR')}{!isGarage && ` / %${CHEST_BAND_WEIGHTS[band] / 100}`}
        </strong>)}
      </div>
      <button className="btn" type="button" disabled={busy || recommended?.status !== 'ready'}
        onClick={() => { setEntries(recommended!.entries); setSimulation(null);
          setMessage(`${recommended!.entries.length} modellik öneri editöre yüklendi. Kaydetmeden canlı sandık değişmez; kaydetmeden önce Oyunculara açık seçimini kontrol et.`); }}>
        {recommended?.status === 'ready' ? `Önerilen ${recommended.entries.length} modeli taslağa yükle` : 'Yeni öneri için dört renk grubunda boşta model gerekli'}
      </button>
      <p className="muted">Editöre yüklemek yayına almaz. Fotoğrafı veya 3D dosyası eksik modeller öneriye girmez; kaydetmeden önce oranları, fiyatı ve yayın durumunu kontrol et.</p>
      {!entries.length ? <p className="muted">Henüz araç eklenmedi.</p> : entries.map(entry => <div key={entry.catalogId} className="tk-chest-entry">
        <div className="tk-chest-row">
          <div><strong>{entry.brand} {entry.model}</strong> <strong style={{ color: CHEST_BAND_COLORS[chestRewardBand(tier, entry.marketValue) ?? 'gray'] }}>{CHEST_BAND_LABELS[chestRewardBand(tier, entry.marketValue) ?? 'gray']}</strong><small>{currentValues(entry, tier)
            ? `${currentValues(entry, tier).minimum.toLocaleString('tr-TR')}–${currentValues(entry, tier).maximum.toLocaleString('tr-TR')} ₺ olası değer`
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
      {valueSummary ? <p className="muted" role="status">Olası en düşük–yüksek araç değeri: {valueSummary.minimum.toLocaleString('tr-TR')}–{valueSummary.maximum.toLocaleString('tr-TR')} ₺. Ağırlıklı ortalama: {valueSummary.average.toLocaleString('tr-TR')} ₺. Bu hesap seçili renk grubundaki yılları kullanır; TK bedeliyle doğrudan karşılaştırılamaz.</p> : null}
      <div style={{ marginTop: 20, display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn" type="button" disabled={!entries.length} onClick={simulate}>10.000 deneme simüle et</button>
        <button className="btn primary" type="button" disabled={busy || !server || !settings || (isGarage ? garageInvalid : published && (total !== 10000 || CHEST_REWARD_BANDS.some(band => bandTotals[band] !== CHEST_BAND_WEIGHTS[band])))} onClick={() => void (isGarage ? saveGarageSettings() : saveSettings())}>{busy ? 'Kaydediliyor…' : isGarage ? published ? 'Garajı kaydet ve yayımla' : 'Garajı kaydet' : published ? 'Sandığı kaydet ve yayımla' : 'Sandık taslağını kaydet'}</button>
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
          <div><strong>{car.brand} {car.model}</strong><small>{car.minMarketValue.toLocaleString('tr-TR')}–{car.maxMarketValue.toLocaleString('tr-TR')} ₺ · {car.exclusionReason ?? (car.eligible ? `${car.eligibleTiers.map(key => CHEST_DEFAULTS[key].name).join(', ')} için uygun` : 'Fotoğraf veya 3D eksik')}</small></div>
          <button className="btn" type="button" disabled={!car.eligible || !car.eligibleTiers.includes(tier) || entries.some(entry => entry.catalogId === car.id) || entries.length >= MAX_RECOMMENDED_CHEST_ENTRIES}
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
    <style>{`.tk-chests-page{display:grid;gap:16px}.tk-chest-appearance{display:grid;gap:16px;margin:18px 0;padding:16px;border:1px solid;border-radius:12px;background:#11151a}.tk-chest-appearance h3{margin:0 0 5px}.tk-chest-appearance-fields,.tk-chest-artwork-fields{display:flex;flex-wrap:wrap;gap:16px}.tk-chest-appearance-fields label{display:grid;gap:6px;min-width:180px}.tk-chest-appearance-fields input[type=text]{width:100%;padding:9px;border:1px solid var(--line);border-radius:6px;background:#101115;color:var(--ink)}.tk-chest-color{display:flex;gap:8px}.tk-chest-color input[type=color]{width:52px;height:39px;background:transparent;border:0}.tk-chest-artwork-field{display:grid;gap:8px;min-width:200px;flex:1}.tk-chest-artwork-field img{width:120px;height:120px;object-fit:contain;background:#080b10;border-radius:8px}.tk-chest-artwork-field input{max-width:260px}.tk-chest-artwork-field button{justify-self:start}.tk-chest-row{display:flex;align-items:center;gap:16px;justify-content:space-between;border-top:1px solid var(--line);padding:12px 0}.tk-chest-row div{flex:1;min-width:120px}.tk-chest-row small{display:block;color:var(--muted);margin-top:3px}.tk-chest-row input{width:94px;margin-left:6px}.tk-chest-template{padding:0 0 12px 12px}.tk-chest-template summary{cursor:pointer;color:var(--yellow);font-weight:700}.tk-chest-template-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0}.tk-chest-template-grid label{display:grid;gap:5px;font-size:12px}.tk-chest-template-grid input{width:100%}.tk-chest-template small{color:var(--muted)}.tk-chests-page input[type=number],.tk-chests-page input[aria-label]{padding:9px;border:1px solid var(--line);border-radius:6px;background:#101115;color:var(--ink)}@media(max-width:600px){.tk-chest-row{flex-wrap:wrap}.tk-chest-row div{flex-basis:100%}}`}</style>
  </div>;
}
