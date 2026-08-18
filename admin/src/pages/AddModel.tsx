import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

const FUELS = ['Benzin', 'Dizel', 'Hibrit', 'Elektrik'];
const TRANSMISSIONS = ['Otomatik', 'Manuel'];
const BODY_TYPES = ['Sedan', 'Hatchback', 'SUV', 'Pickup', 'Coupe', 'Station'];
const CATEGORIES = ['automobile', 'suv', 'electric', 'motorcycle', 'marine', 'atv', 'utv', 'caravan'];

// Adım 1: Katalog kaydı — marka + model + 3D + temel özellikler. Sonra bu modelden
// (İlan Oluştur sayfasında) araç/ilan üretilir.
export function AddModel() {
  const genUploadUrl = useMutation(api.vehicleModels.adminGenerateUploadUrl);
  const registerModel = useMutation(api.vehicleModels.adminRegister);
  const addModel = useMutation(api.catalog.addModel);
  const importDefaults = useMutation(api.catalog.importDefaults);
  const addPhoto = useMutation(api.catalog.addPhoto);
  const removePhoto = useMutation(api.catalog.removePhoto);
  const catalog = useQuery(api.catalog.list);
  const [importMsg, setImportMsg] = useState('');
  const [photoModelId, setPhotoModelId] = useState('');
  const [photoBusy, setPhotoBusy] = useState('');
  const photoModel = catalog?.find((c) => c.id === photoModelId);

  const uploadPhotos = async (files: FileList | null) => {
    if (!files || !photoModelId) return;
    setPhotoBusy(`0/${files.length}`);
    let done = 0;
    for (const file of Array.from(files)) {
      try {
        const url = await genUploadUrl({});
        const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': file.type || 'image/jpeg' }, body: file });
        const { storageId } = await res.json();
        await addPhoto({ id: photoModelId as never, storageId });
        done += 1;
        setPhotoBusy(`${done}/${files.length}`);
      } catch { /* tek foto hatası diğerlerini durdurmasın */ }
    }
    setPhotoBusy('');
  };

  const doImport = async () => {
    setImportMsg('İçe aktarılıyor…');
    try { const r = await importDefaults({}); setImportMsg(`${r.added} model eklendi (toplam katalog: ${r.total}).`); }
    catch (e) { setImportMsg(e instanceof Error ? e.message : 'İçe aktarma başarısız.'); }
  };

  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState('automobile');
  const [bodyType, setBodyType] = useState('Sedan');
  const [defaultFuel, setDefaultFuel] = useState('Benzin');
  const [defaultTransmission, setDefaultTransmission] = useState('Otomatik');
  const [baseMarketValue, setBaseMarketValue] = useState(1500000);
  const [uploadState, setUploadState] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const upload3d = async (file: File | null) => {
    if (!file) return;
    setErr(''); setUploadState('Yükleniyor…');
    try {
      const url = await genUploadUrl({});
      const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': file.type || 'model/gltf-binary' }, body: file });
      const { storageId } = await res.json();
      const s = (slug.trim() || `${brand}-${model}`).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
      const saved = await registerModel({ slug: s, storageId });
      setSlug(saved);
      setUploadState(`Yüklendi ✓ slug: ${saved}`);
    } catch (e) {
      setUploadState('');
      setErr(e instanceof Error ? e.message : '3D yükleme başarısız.');
    }
  };

  const save = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      await addModel({ brand, model, model3d: slug, category, bodyType, defaultFuel, defaultTransmission, baseMarketValue: Number(baseMarketValue) });
      setMsg(`${brand} ${model} katalog kaydı eklendi ✓ Artık "İlan Oluştur"dan araç üretebilirsin.`);
      setBrand(''); setModel(''); setSlug(''); setUploadState('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kaydedilemedi.');
    } finally { setBusy(false); }
  };

  return (
    <>
        <section className="card form">
          <h2>Yeni Katalog Modeli</h2>
          <div className="row2">
            <div className="field"><label>Marka</label><input value={brand} onChange={(e) => setBrand(e.target.value)} placeholder="Renoo" /></div>
            <div className="field"><label>Model</label><input value={model} onChange={(e) => setModel(e.target.value)} placeholder="Klio" /></div>
          </div>
          <div className="row3">
            <div className="field"><label>Kategori</label><select value={category} onChange={(e) => setCategory(e.target.value)}>{CATEGORIES.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>Kasa</label><select value={bodyType} onChange={(e) => setBodyType(e.target.value)}>{BODY_TYPES.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>Baz piyasa değeri (₺)</label><input type="number" value={baseMarketValue} onChange={(e) => setBaseMarketValue(Number(e.target.value))} /></div>
          </div>
          <div className="row2">
            <div className="field"><label>Varsayılan yakıt</label><select value={defaultFuel} onChange={(e) => setDefaultFuel(e.target.value)}>{FUELS.map((c) => <option key={c}>{c}</option>)}</select></div>
            <div className="field"><label>Varsayılan vites</label><select value={defaultTransmission} onChange={(e) => setDefaultTransmission(e.target.value)}>{TRANSMISSIONS.map((c) => <option key={c}>{c}</option>)}</select></div>
          </div>

          <h2 style={{ marginTop: 18 }}>3D Model (.glb)</h2>
          <div className="row2">
            <div className="field"><label>Slug (boşsa marka-model)</label><input value={slug} onChange={(e) => setSlug(e.target.value)} placeholder="renoo-klio" /></div>
            <div className="field"><label>Dosya</label><input type="file" accept=".glb,model/gltf-binary" onChange={(e) => upload3d(e.target.files?.[0] ?? null)} /></div>
          </div>
          {uploadState ? <p className="muted">{uploadState}</p> : null}

          {err ? <p className="error">{err}</p> : null}
          {msg ? <p className="ok">{msg}</p> : null}
          <button className="btn primary big" disabled={busy || !brand || !model || !slug} onClick={save}>{busy ? 'Kaydediliyor…' : 'Katalog Modelini Kaydet'}</button>
        </section>

        <section className="card">
          <div className="dmg-head">
            <h2>Kayıtlı Modeller ({catalog?.length ?? 0})</h2>
            <button className="btn" onClick={doImport}>Mevcut katalogu içe aktar (48)</button>
          </div>
          {importMsg ? <p className="muted">{importMsg}</p> : null}
          {catalog === undefined ? <p className="muted">Yükleniyor…</p> : catalog.length === 0 ? <p className="muted">Henüz model yok.</p> : (
            <table className="tbl"><thead><tr><th>Marka</th><th>Model</th><th>3D slug</th><th>Kategori</th></tr></thead>
              <tbody>{catalog.map((c) => <tr key={c.id}><td>{c.brand}</td><td>{c.model}</td><td className="muted">{c.model3d}</td><td>{c.photos.length} 📷</td></tr>)}</tbody>
            </table>
          )}
        </section>

        <section className="card form">
          <h2>Model Fotoğrafları</h2>
          <p className="hint">Modele fotoğraf yükle; ilan oluştururken bu fotoğraflar otomatik ilana eklenir.</p>
          <div className="field"><label>Model</label>
            <select value={photoModelId} onChange={(e) => setPhotoModelId(e.target.value)}>
              <option value="">— model seç —</option>
              {catalog?.map((c) => <option key={c.id} value={c.id}>{c.brand} {c.model} ({c.photos.length} foto)</option>)}
            </select>
          </div>
          {photoModel && (
            <>
              <div className="field"><label>Fotoğraf ekle (birden çok seçebilirsin)</label>
                <input type="file" accept="image/*" multiple onChange={(e) => uploadPhotos(e.target.files)} />
              </div>
              {photoBusy ? <p className="muted">Yükleniyor {photoBusy}…</p> : null}
              <div className="photo-grid">
                {photoModel.photos.length === 0 ? <p className="muted">Bu modelde henüz foto yok.</p> : photoModel.photos.map((p) => (
                  <div key={p.id} className="photo-thumb">
                    {p.url ? <img src={p.url} alt="" /> : null}
                    <button className="photo-del" onClick={() => removePhoto({ id: photoModel.id as never, storageId: p.id })}>✕</button>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </>
  );
}
