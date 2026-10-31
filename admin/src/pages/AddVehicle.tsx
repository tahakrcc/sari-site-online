import { useState, type ReactNode } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';
import { listingPhotoOrder } from '../../../shared/listingPhotoOrder';
import { BodyDiagram, emptyBodyMap, randomBodyMap, toPaintedReplaced, type BodyMap } from '../components/BodyDiagram';
import { useMinuteRefreshKey } from '../lib/useMinuteRefreshKey';

// Adım 2: Katalogdan bir marka/model seç → araca özel bilgileri gir (hasar/boya random) →
// createSystemVehicle. 3D, seçilen katalog modelinden (model3d) otomatik gelir.

const FUELS = ['Benzin', 'Dizel', 'Hibrit', 'Elektrik'];
const TRANSMISSIONS = ['Otomatik', 'Manuel'];
const TRACTIONS = ['Önden Çekiş', 'Arkadan İtiş', '4x4'];
const COLORS = ['graphite', 'blue', 'red', 'white', 'green'];
const RARITIES = ['standard', 'special', 'rare', 'unique'] as const;
const AIRBAGS = ['original', 'repaired', 'deployed'];

const rndInt = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;
const pick = <T,>(arr: T[]): T => arr[rndInt(0, arr.length - 1)];

type Condition = {
  enginePercent: number; transmissionPercent: number; bodyPercent: number; overallPercent: number;
  damageRecord: number; airbagStatus: string; mileageVerified: boolean;
};
const freshCondition = (): Condition => ({ enginePercent: 90, transmissionPercent: 90, bodyPercent: 90, overallPercent: 90, damageRecord: 0, airbagStatus: 'original', mileageVerified: true });

export function CreateListing() {
  const refreshKey = useMinuteRefreshKey();
  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogPage = usePaginatedQuery(
    api.catalog.listPaged,
    { search: catalogSearch.trim() || undefined },
    { initialNumItems: 80 },
  );
  const catalog = catalogPage.results;
  const createVehicle = useMutation(api.admin.createSystemVehicle);
  const createTokenOffer = useMutation(api.tkOffers.create);
  const tokenOffersPage = usePaginatedQuery(api.tkOffers.adminListPaged, {}, { initialNumItems: 40 });
  const tokenOffers = tokenOffersPage.results;
  const setTokenOfferPublished = useMutation(api.tkOffers.setPublished);
  const listedTokenVehiclesPage = usePaginatedQuery(api.admin.tokenVehiclesPaged, { listed: true }, { initialNumItems: 40 });
  const hiddenTokenVehiclesPage = usePaginatedQuery(api.admin.tokenVehiclesPaged, { listed: false }, { initialNumItems: 40 });
  const tokenVehicles = [...listedTokenVehiclesPage.results, ...hiddenTokenVehiclesPage.results];
  const tokenFeatureEnabled = useQuery(api.admin.tokenFeatureStatus, {});
  const tokenShopStats = useQuery(api.admin.tokenShopStats, { refreshKey });
  const tokenShopSales = useQuery(api.admin.tokenShopSales, {});
  const setTokenVehicleListed = useMutation(api.admin.setTokenVehicleListed);
  const setTokenFeatureStatus = useMutation(api.admin.setTokenFeatureStatus);
  const weeklyBrands = useQuery(api.adminWeeklyBrand.current, { refreshKey });
  const replaceWeeklyBrand = useMutation(api.adminWeeklyBrand.replace);

  const [modelId, setModelId] = useState('');
  const selected = catalog.find((c) => c.id === modelId);

  const [d, setD] = useState({
    trim: 'Standart', year: 2022, mileage: 30000, color: 'graphite', colorName: 'Grafit Gri',
    fuel: 'Benzin', transmission: 'Otomatik', bodyType: 'Sedan', motorPower: 120, engineVolume: 1600,
    traction: 'Önden Çekiş', marketValue: 1500000, salePrice: 1450000, rarity: 'standard' as (typeof RARITIES)[number],
    specialName: '', editionSize: 25, saleChannel: 'cash' as 'cash' | 'token' | 'token-draft' | 'draft', tkTokenPrice: 160, tkRequiredSeals: 4,
  });
  const set = (patch: Partial<typeof d>) => setD((prev) => ({ ...prev, ...patch }));
  const [cond, setCond] = useState<Condition>(freshCondition());
  const setC = (patch: Partial<Condition>) => setCond((prev) => ({ ...prev, ...patch }));
  const [bodyMap, setBodyMap] = useState<BodyMap>(emptyBodyMap());
  const [count, setCount] = useState(1);
  const [startsAt, setStartsAt] = useState('');
  const [endsAt, setEndsAt] = useState('');
  const [oldWeeklyBrand, setOldWeeklyBrand] = useState('');
  const [newWeeklyBrand, setNewWeeklyBrand] = useState('');
  const [weeklyBrandReason, setWeeklyBrandReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const rndCondition = () => ({ enginePercent: rndInt(45, 98), transmissionPercent: rndInt(45, 98), bodyPercent: rndInt(45, 98), overallPercent: rndInt(45, 98), damageRecord: Math.random() < 0.5 ? 0 : rndInt(20, 300) * 500, airbagStatus: pick(AIRBAGS), mileageVerified: Math.random() > 0.2 });

  // Katalog modeli seçilince varsayılanları doldur.
  const chooseModel = (id: string) => {
    setModelId(id);
    const m = catalog.find((c) => c.id === id);
    if (m) set({ fuel: m.defaultFuel, transmission: m.defaultTransmission, bodyType: m.bodyType, marketValue: m.baseMarketValue, salePrice: Math.round(m.baseMarketValue * 0.97) });
  };

  const randomizeAll = () => {
    setCond({ enginePercent: rndInt(45, 98), transmissionPercent: rndInt(45, 98), bodyPercent: rndInt(45, 98), overallPercent: rndInt(45, 98), damageRecord: Math.random() < 0.5 ? 0 : rndInt(20, 300) * 500, airbagStatus: pick(AIRBAGS), mileageVerified: Math.random() > 0.2 });
    setBodyMap(randomBodyMap());
  };

  const submit = async () => {
    if (!selected) return;
    setErr(''); setMsg(''); setBusy(true);
    const n = Math.max(1, Math.min(100, Number(count) || 1));
    const photoStart = selected.photos.length > 1 ? Math.floor(Math.random() * selected.photos.length) : 0;
    let made = 0;
    try {
      if (d.saleChannel === 'token' || d.saleChannel === 'token-draft') {
        if (!selected.photos.length) throw new Error('Jeton serisi için katalog fotoğrafı ekle.');
        if (d.rarity !== 'rare' && d.rarity !== 'unique') throw new Error('Jeton serisinde nadir veya tekil araç seç.');
        const stock = d.rarity === 'unique' ? 1 : Number(d.editionSize);
        await createTokenOffer({
          vehicle: {
            brand: selected.brand, model: selected.model, model3d: selected.model3d,
            category: selected.category,
            photoStorageId: selected.photos[photoStart].id,
            trim: d.trim, year: Number(d.year), mileage: Number(d.mileage), color: d.color, colorName: d.colorName,
            fuel: d.fuel, transmission: d.transmission, bodyType: d.bodyType, motorPower: Number(d.motorPower),
            engineVolume: Number(d.engineVolume), traction: d.traction, marketValue: Number(d.marketValue),
            rarity: d.rarity, specialName: d.specialName.trim(), condition: { ...cond, ...toPaintedReplaced(bodyMap) },
          },
          price: Number(d.tkTokenPrice), requiredSeals: Number(d.tkRequiredSeals), stock,
          published: d.saleChannel === 'token',
          startsAt: startsAt ? new Date(startsAt).getTime() : undefined,
          endsAt: endsAt ? new Date(endsAt).getTime() : undefined,
        });
        setMsg(`${selected.brand} ${selected.model} · ${stock} araçlık seri oluşturuldu ✓`);
        return;
      }
      for (let i = 0; i < n; i++) {
        const many = n > 1;
        // Toplu eklemede her araç birbirinden farklı olsun: km + hasar/boya rastgele.
        const mileageI = many ? Math.round(Number(d.mileage) * (0.75 + Math.random() * 0.5)) : Number(d.mileage);
        const condition = many
          ? { ...rndCondition(), ...toPaintedReplaced(randomBodyMap()) }
          : { ...cond, ...toPaintedReplaced(bodyMap) };
        await createVehicle({
          draft: {
            brand: selected.brand, model: selected.model, model3d: selected.model3d, trim: d.trim,
            mediaStorageIds: selected.photos.length
              ? listingPhotoOrder(selected.photos.map((photo) => photo.id), photoStart + i)
              : undefined,
            year: Number(d.year), mileage: mileageI, color: d.color, colorName: d.colorName,
            fuel: d.fuel, transmission: d.transmission, bodyType: d.bodyType, motorPower: Number(d.motorPower),
            engineVolume: Number(d.engineVolume), traction: d.traction, marketValue: Number(d.marketValue),
            salePrice: Number(d.salePrice), rarity: d.rarity, specialName: d.specialName.trim() || undefined,
            editionSize: d.rarity === 'rare' ? Number(d.editionSize) : undefined,
            publishAsListing: d.saleChannel === 'cash',
            tkTokenPrice: undefined,
            tkRequiredSeals: undefined,
            tkTokenListed: undefined,
            condition,
          },
        });
        made += 1;
        if (many) setMsg(`${made}/${n} ekleniyor…`);
      }
      setMsg(n > 1 ? `${made} araç eklendi ✓ Uygulamada görünecek.` : `${selected.brand} ${selected.model} eklendi ✓`);
    } catch (e) {
      setErr(`${made} araç eklendi, sonra hata: ${e instanceof Error ? e.message : 'bilinmeyen'}`);
    } finally { setBusy(false); }
  };

  return (
    <>
        <section className="card form">
          <h2>1) Marka / Model seç</h2>
          <div className="field"><label>Katalogda ara</label><input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Marka veya model" /></div>
          {catalogPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : catalog.length === 0 ? (
            <p className="muted">Henüz katalog modeli yok. Önce <Link to="/models/new">Marka/Model & 3D Ekle</Link>.</p>
          ) : (
            <div className="field"><label>Katalog modeli</label>
              <select value={modelId} onChange={(e) => chooseModel(e.target.value)}>
                <option value="">— seç —</option>
                {catalog.map((c) => <option key={c.id} value={c.id}>{c.brand} {c.model} ({c.model3d})</option>)}
              </select>
            </div>
          )}
          {catalogPage.status === 'CanLoadMore' ? <button type="button" className="btn load-more" onClick={() => catalogPage.loadMore(80)}>Daha fazla model yükle</button> : null}
          {selected && (
            selected.photos.length ? (
              <>
                <p className="hint">Bu modelin {selected.photos.length} kayıtlı fotoğrafı ilana eklenecek:</p>
                <div className="photo-grid">
                  {selected.photos.map((p) => <div key={p.id} className="photo-thumb">{p.url ? <img src={p.url} alt="" /> : null}</div>)}
                </div>
              </>
            ) : <p className="hint">⚠ Bu modelde kayıtlı foto yok — ilan fotosuz olur. Fotoğraf eklemek için "Marka/Model & 3D Ekle → Model Fotoğrafları".</p>
          )}
        </section>

        {selected && (
          <>
            <section className="card form">
              <h2>2) Araç bilgileri</h2>
              <div className="row3">
                <Field label="Paket"><input value={d.trim} onChange={(e) => set({ trim: e.target.value })} /></Field>
                <Field label="Yıl"><input type="number" value={d.year} onChange={(e) => set({ year: Number(e.target.value) })} /></Field>
                <Field label="Kilometre"><input type="number" value={d.mileage} onChange={(e) => set({ mileage: Number(e.target.value) })} /></Field>
              </div>
              <div className="row3">
                <Field label="Yakıt"><Select value={d.fuel} options={FUELS} onChange={(v) => set({ fuel: v })} /></Field>
                <Field label="Vites"><Select value={d.transmission} options={TRANSMISSIONS} onChange={(v) => set({ transmission: v })} /></Field>
                <Field label="Çekiş"><Select value={d.traction} options={TRACTIONS} onChange={(v) => set({ traction: v })} /></Field>
              </div>
              <div className="row3">
                <Field label="Renk"><Select value={d.color} options={COLORS} onChange={(v) => set({ color: v })} /></Field>
                <Field label="Renk adı"><input value={d.colorName} onChange={(e) => set({ colorName: e.target.value })} /></Field>
                <Field label="Nadirlik"><Select value={d.rarity} options={[...RARITIES]} onChange={(v) => set({ rarity: v as (typeof RARITIES)[number] })} /></Field>
              </div>
              <div className="row3">
                <Field label="Motor gücü (hp)"><input type="number" value={d.motorPower} onChange={(e) => set({ motorPower: Number(e.target.value) })} /></Field>
                <Field label="Motor hacmi (cc)"><input type="number" value={d.engineVolume} onChange={(e) => set({ engineVolume: Number(e.target.value) })} /></Field>
                <Field label="Satış fiyatı (₺)"><input type="number" value={d.salePrice} onChange={(e) => set({ salePrice: Number(e.target.value) })} /></Field>
              </div>
              <Field label="Piyasa değeri (₺)"><input type="number" value={d.marketValue} onChange={(e) => set({ marketValue: Number(e.target.value) })} /></Field>
              {(d.rarity === 'rare' || d.rarity === 'unique') && (
                <div className="row2">
                  <Field label="Özel isim"><input value={d.specialName} onChange={(e) => set({ specialName: e.target.value })} placeholder="Heritage" /></Field>
                  {d.rarity === 'rare' && <Field label="Üretim adedi"><input type="number" value={d.editionSize} onChange={(e) => set({ editionSize: Number(e.target.value) })} /></Field>}
                </div>
              )}
              <Field label="Satış kanalı"><select value={d.saleChannel} onChange={(e) => set({ saleChannel: e.target.value as typeof d.saleChannel })}>
                <option value="cash">Sistem pazarı · ₺</option><option value="token">Koleksiyon mağazası · TK Jetonu</option><option value="token-draft">TK Jetonu taslağı · gizli</option><option value="draft">Taslak · satışa kapalı</option>
              </select></Field>
              {(d.saleChannel === 'token' || d.saleChannel === 'token-draft') && <>
                <p className="hint">Yalnızca nadir veya tekil araçlar jetonla satılır. Araç ve seri numarası satın alma anında üretilir.</p>
                <div className="row2">
                  <Field label="TK Jetonu fiyatı"><input type="number" min={1} max={100000} value={d.tkTokenPrice} onChange={(e) => set({ tkTokenPrice: Number(e.target.value) })} /></Field>
                  <Field label="Gereken haftalık mühür"><input type="number" min={0} max={100} value={d.tkRequiredSeals} onChange={(e) => set({ tkRequiredSeals: Number(e.target.value) })} /></Field>
                </div>
                <div className="row2">
                  <Field label="Satış başlangıcı (isteğe bağlı)"><input type="datetime-local" value={startsAt} onChange={e => setStartsAt(e.target.value)} /></Field>
                  <Field label="Satış bitişi (isteğe bağlı)"><input type="datetime-local" value={endsAt} onChange={e => setEndsAt(e.target.value)} /></Field>
                </div>
              </>}
              {d.saleChannel !== 'token' && d.saleChannel !== 'token-draft' && <div className="row2" style={{ marginTop: 12 }}>
                <Field label="Adet (toplu ekleme)"><input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} /></Field>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}><p className="hint" style={{ margin: 0 }}>1'den büyükse her araç farklı km + hasar/boya ile eklenir. Nadir/tekil için 1 kullan.</p></div>
              </div>}
            </section>

            <section className="card form">
              <div className="dmg-head"><h2>3) Hasar / Boya</h2><button className="btn primary" onClick={randomizeAll}>🎲 Hepsini Randomla</button></div>
              <RandomNum label="Motor kondisyonu %" value={cond.enginePercent} onSet={(v) => setC({ enginePercent: v })} rnd={() => rndInt(45, 98)} />
              <RandomNum label="Şanzıman kondisyonu %" value={cond.transmissionPercent} onSet={(v) => setC({ transmissionPercent: v })} rnd={() => rndInt(45, 98)} />
              <RandomNum label="Gövde kondisyonu %" value={cond.bodyPercent} onSet={(v) => setC({ bodyPercent: v })} rnd={() => rndInt(45, 98)} />
              <RandomNum label="Genel kondisyon %" value={cond.overallPercent} onSet={(v) => setC({ overallPercent: v })} rnd={() => rndInt(45, 98)} />
              <RandomNum label="Hasar kaydı (₺)" value={cond.damageRecord} onSet={(v) => setC({ damageRecord: v })} rnd={() => (Math.random() < 0.5 ? 0 : rndInt(20, 300) * 500)} />
              <BodyDiagram value={bodyMap} onChange={setBodyMap} onRandom={() => setBodyMap(randomBodyMap())} />
              <div className="dmg-row">
                <div style={{ flex: 1 }}><label>Airbag</label><Select value={cond.airbagStatus} options={AIRBAGS} onChange={(v) => setC({ airbagStatus: v })} /></div>
                <button className="btn" onClick={() => setC({ airbagStatus: pick(AIRBAGS) })}>🎲</button>
                <label className="checkline" style={{ margin: 0 }}><input type="checkbox" checked={cond.mileageVerified} onChange={(e) => setC({ mileageVerified: e.target.checked })} /> Km doğrulandı</label>
                <button className="btn" onClick={() => setC({ mileageVerified: Math.random() > 0.2 })}>🎲</button>
              </div>
            </section>

            {err ? <div className="error card">{err}</div> : null}
            {msg ? <div className="ok card">{msg}</div> : null}
            <button className="btn primary big" disabled={busy} onClick={submit}>{busy ? 'Ekleniyor…' : 'Aracı Ekle'}</button>
          </>
        )}
        <section className="card form">
          <h2>TK Jetonu koleksiyon stoğu</h2>
          {tokenShopStats ? <p className="hint">{tokenShopStats.sales} satış · {tokenShopStats.spentTokens.toLocaleString('tr-TR')} TK harcandı</p> : null}
          {err && !selected ? <div className="error card">{err}</div> : null}
          <p className="hint">Oyuncu özelliği: <strong>{tokenFeatureEnabled ? 'Açık' : 'Kapalı'}</strong>. Kapalıyken yeni görev kazanımı ve jetonlu satın alma durur; mevcut bakiyeler korunur.</p>
          <button className="btn" disabled={busy || tokenFeatureEnabled === undefined} onClick={async () => {
            setBusy(true); setErr('');
            try { await setTokenFeatureStatus({ enabled: !tokenFeatureEnabled }); }
            catch (error) { setErr(error instanceof Error ? error.message : 'Özellik durumu değiştirilemedi.'); }
            finally { setBusy(false); }
          }}>{tokenFeatureEnabled ? 'Oyuncu özelliğini kapat' : 'Oyuncu özelliğini aç'}</button>
          <p className="hint">Jetonluk taslakları buradan yayınlayabilir veya satıştan kaldırabilirsin. Satılan araçlar yeniden yayınlanmaz.</p>
          {tokenOffers?.map(item => <div key={item.id} className="row2" style={{ alignItems: 'center', marginBottom: 10 }}>
            <div><strong>{item.name}</strong><div className="hint">{item.price} TK · {item.requiredSeals} mühür · {item.sold}/{item.stock} satıldı · {item.published ? 'Yayında' : 'Gizli'}</div></div>
            <button className="btn" disabled={busy || (item.published === false && item.sold >= item.stock)} onClick={async () => {
              setBusy(true); setErr('');
              try { await setTokenOfferPublished({ offerId: item.id, published: !item.published }); }
              catch (error) { setErr(error instanceof Error ? error.message : 'Yayın durumu değiştirilemedi.'); }
              finally { setBusy(false); }
            }}>{item.published ? 'Satıştan kaldır' : 'Yayınla'}</button>
          </div>)}
          {tokenOffersPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => tokenOffersPage.loadMore(40)}>Daha fazla seri yükle</button> : null}
          {tokenVehicles?.length ? tokenVehicles.map((item) => <div key={item.gameId} className="row2" style={{ alignItems: 'center', marginBottom: 10 }}>
            <div><strong>{item.name}</strong><div className="hint">{item.gameId} · {item.price} TK · {item.requiredSeals} mühür · {item.sold ? 'Satıldı' : item.listed ? 'Yayında' : 'Gizli'}</div></div>
            <button className="btn" disabled={item.sold || busy} onClick={async () => {
              setBusy(true); setErr('');
              try { await setTokenVehicleListed({ gameId: item.gameId, listed: !item.listed }); }
              catch (error) { setErr(error instanceof Error ? error.message : 'Yayın durumu değiştirilemedi.'); }
              finally { setBusy(false); }
            }}>{item.listed ? 'Satıştan kaldır' : 'Yayınla'}</button>
          </div>) : <p className="hint">Henüz jetonluk araç yok.</p>}
          {listedTokenVehiclesPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => listedTokenVehiclesPage.loadMore(40)}>Daha fazla yayındaki araç yükle</button> : null}
          {hiddenTokenVehiclesPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => hiddenTokenVehiclesPage.loadMore(40)}>Daha fazla gizli araç yükle</button> : null}
          {tokenShopSales?.length ? <>
            <h3>Son satışlar</h3>
            {tokenShopSales.slice(0, 10).map(sale => <div key={`${sale.vehicleGameId}-${sale.purchasedAt}`} className="hint" style={{ marginBottom: 8 }}>
              <strong>{sale.vehicleName}</strong> {sale.serialNumber ?? ''} · {sale.playerName} · {sale.price} TK · {new Date(sale.purchasedAt).toLocaleString('tr-TR')}
            </div>)}
          </> : null}
        </section>
        <section className="card form">
          <h2>Haftalık marka görevleri</h2>
          {err ? <div className="error card">{err}</div> : null}
          {msg ? <div className="ok card">{msg}</div> : null}
          {!weeklyBrands ? <p className="hint">Bu haftanın marka görevleri henüz oluşmadı.</p> : <>
            <p className="hint">Aktif markalar: {weeklyBrands.brands.map(item => `${item.brand} (${item.available})`).join(' · ')}</p>
            <p className="hint">Arzı tükenen bir markayı değiştirirken alınmış ödüller korunur; aynı ödül yeni markadan ikinci kez alınamaz.</p>
            <div className="row2">
              <Field label="Değiştirilecek marka"><select value={oldWeeklyBrand} onChange={event => setOldWeeklyBrand(event.target.value)}>
                <option value="">— seç —</option>{weeklyBrands.brands.map(item => <option key={item.brand} value={item.brand}>{item.brand} · {item.available} aktif</option>)}
              </select></Field>
              <Field label="Yeni marka"><select value={newWeeklyBrand} onChange={event => setNewWeeklyBrand(event.target.value)}>
                <option value="">— seç —</option>{weeklyBrands.candidates.map(item => <option key={item.brand} value={item.brand}>{item.brand} · {item.available} aktif</option>)}
              </select></Field>
            </div>
            <Field label="Değişiklik gerekçesi"><input value={weeklyBrandReason} onChange={event => setWeeklyBrandReason(event.target.value)} placeholder="Örn. aktif ilan kalmadı" /></Field>
            <button className="btn" disabled={busy || !oldWeeklyBrand || !newWeeklyBrand || weeklyBrandReason.trim().length < 5} onClick={async () => {
              setBusy(true); setErr(''); setMsg('');
              try {
                await replaceWeeklyBrand({ oldBrand: oldWeeklyBrand, newBrand: newWeeklyBrand, reason: weeklyBrandReason });
                setMsg(`${oldWeeklyBrand} yerine ${newWeeklyBrand} getirildi ✓`);
                setOldWeeklyBrand(''); setNewWeeklyBrand(''); setWeeklyBrandReason('');
              } catch (error) { setErr(error instanceof Error ? error.message : 'Marka değiştirilemedi.'); }
              finally { setBusy(false); }
            }}>Markayı değiştir</button>
            {weeklyBrands.changes.length ? <>
              <h3>Değişiklik geçmişi</h3>
              {weeklyBrands.changes.map(change => <p key={`${change.changedAt}-${change.oldBrand}`} className="hint">
                {change.oldBrand} → {change.newBrand} · {change.reason} · {change.changedByName} · {new Date(change.changedAt).toLocaleString('tr-TR')}
              </p>)}
            </> : null}
          </>}
        </section>
      </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}
function Select({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  return <select value={value} onChange={(e) => onChange(e.target.value)}>{options.map((o) => <option key={o} value={o}>{o}</option>)}</select>;
}
function RandomNum({ label, value, onSet, rnd }: { label: string; value: number; onSet: (v: number) => void; rnd: () => number }) {
  return <div className="dmg-row"><div style={{ flex: 1 }}><label>{label}</label><input type="number" value={value} onChange={(e) => onSet(Number(e.target.value))} /></div><button className="btn" onClick={() => onSet(rnd())}>🎲</button></div>;
}
