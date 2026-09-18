import { useState, type ReactNode } from 'react';
import { useMutation, usePaginatedQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';
import { listingPhotoOrder } from '../../../shared/listingPhotoOrder';
import { BodyDiagram, emptyBodyMap, randomBodyMap, toPaintedReplaced, type BodyMap } from '../components/BodyDiagram';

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
  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogPage = usePaginatedQuery(
    api.catalog.listPaged,
    { search: catalogSearch.trim() || undefined },
    { initialNumItems: 80 },
  );
  const catalog = catalogPage.results;
  const createVehicle = useMutation(api.admin.createSystemVehicle);

  const [modelId, setModelId] = useState('');
  const selected = catalog.find((c) => c.id === modelId);

  const [d, setD] = useState({
    trim: 'Standart', year: 2022, mileage: 30000, color: 'graphite', colorName: 'Grafit Gri',
    fuel: 'Benzin', transmission: 'Otomatik', bodyType: 'Sedan', motorPower: 120, engineVolume: 1600,
    traction: 'Önden Çekiş', marketValue: 1500000, salePrice: 1450000, rarity: 'standard' as (typeof RARITIES)[number],
    specialName: '', editionSize: 25, publishAsListing: true,
  });
  const set = (patch: Partial<typeof d>) => setD((prev) => ({ ...prev, ...patch }));
  const [cond, setCond] = useState<Condition>(freshCondition());
  const setC = (patch: Partial<Condition>) => setCond((prev) => ({ ...prev, ...patch }));
  const [bodyMap, setBodyMap] = useState<BodyMap>(emptyBodyMap());
  const [count, setCount] = useState(1);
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
            editionSize: d.rarity === 'rare' ? Number(d.editionSize) : undefined, publishAsListing: d.publishAsListing, condition,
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
              <label className="checkline"><input type="checkbox" checked={d.publishAsListing} onChange={(e) => set({ publishAsListing: e.target.checked })} /> İlan olarak yayınla</label>
              <div className="row2" style={{ marginTop: 12 }}>
                <Field label="Adet (toplu ekleme)"><input type="number" min={1} max={100} value={count} onChange={(e) => setCount(Number(e.target.value))} /></Field>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}><p className="hint" style={{ margin: 0 }}>1'den büyükse her araç farklı km + hasar/boya ile eklenir. Nadir/tekil için 1 kullan.</p></div>
              </div>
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
