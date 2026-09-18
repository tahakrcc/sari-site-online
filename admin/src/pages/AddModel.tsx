import { useEffect, useState, useRef } from 'react';
import { useAction, useMutation, usePaginatedQuery } from 'convex/react';

import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';
import { uploadBlobWithTimeout } from '../lib/upload';

const FUELS = ['Benzin', 'Dizel', 'Hibrit', 'Elektrik'];
const TRANSMISSIONS = ['Otomatik', 'Manuel'];
const BODY_TYPES = [
  'Sedan', 'Hatchback', 'SUV', 'Pickup', 'Coupe', 'Station', 'Station Wagon',
  'Elektrikli Sedan', 'Elektrikli SUV', 'Naked', 'Sport', 'Touring', 'Day Cruiser',
  'Motoryat', 'RIB', 'Arazi ATV', 'Sport UTV', 'İş UTV', 'Motokaravan', 'Çekme Karavan',
  'Motosiklet', 'Tekne', 'ATV', 'UTV', 'Karavan', 'Klasik', 'Ticari',
];
const CATEGORIES = ['automobile', 'suv', 'electric', 'motorcycle', 'marine', 'atv', 'utv', 'caravan', 'classic', 'commercial'];
const RAW_LIMIT = 80 * 1024 * 1024;

type BatchPhotoModel = {
  id: Id<'vehicleCatalog'>;
  brand: string;
  model: string;
  modelUrl: string;
};

const formatBytes = (bytes?: number) => bytes == null ? '—' : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
const cleanSlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

export function AddModel() {
  const genUploadUrl = useMutation(api.vehicleModels.adminGenerateUploadUrl);
  const optimizeModel = useAction(api.vehicleModelProcessing.optimizeAndRegister);
  const verifyAdminImage = useAction(api.imageProcessing.verifyAdminImage);
  const addModel = useMutation(api.catalog.addModel);
  const removeModel = useMutation(api.catalog.removeModel);
  const importDefaults = useMutation(api.catalog.importDefaults);
  const addPhoto = useMutation(api.catalog.addPhoto);
  const removePhoto = useMutation(api.catalog.removePhoto);
  const [catalogSearch, setCatalogSearch] = useState('');
  const catalogPage = usePaginatedQuery(
    api.catalog.listPaged,
    { search: catalogSearch.trim() || undefined },
    { initialNumItems: 40 },
  );
  const catalog = catalogPage.results;
  const [modelFileSearch, setModelFileSearch] = useState('');
  const modelFilePage = usePaginatedQuery(
    api.vehicleModels.listPaged,
    { search: modelFileSearch.trim() || undefined },
    { initialNumItems: 40 },
  );

  const [editingId, setEditingId] = useState<Id<'vehicleCatalog'> | null>(null);
  const [brand, setBrand] = useState('');
  const [model, setModel] = useState('');
  const [slug, setSlug] = useState('');
  const [category, setCategory] = useState('automobile');
  const [bodyType, setBodyType] = useState('Sedan');
  const [defaultFuel, setDefaultFuel] = useState('Benzin');
  const [defaultTransmission, setDefaultTransmission] = useState('Otomatik');
  const [baseMarketValue, setBaseMarketValue] = useState(1_500_000);
  const [previewUrl, setPreviewUrl] = useState('');
  const [uploadState, setUploadState] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const [importMsg, setImportMsg] = useState('');
  const [photoModelId, setPhotoModelId] = useState<Id<'vehicleCatalog'> | ''>('');
  const [photoBusy, setPhotoBusy] = useState('');
  const [autoPhotoStatus, setAutoPhotoStatus] = useState('');
  const [batchPhotoModel, setBatchPhotoModel] = useState<BatchPhotoModel | null>(null);
  const [batchPhotoBusy, setBatchPhotoBusy] = useState(false);
  const [batchPhotoStatus, setBatchPhotoStatus] = useState('');
  const viewerRef = useRef<any>(null);
  const stopBatchPhotosRef = useRef(false);
  const photoModel = catalog.find((item) => item.id === photoModelId);
  const missingPhotoCount = catalog.filter((item) => item.photos.length === 0).length;
  const viewerSource = batchPhotoModel?.modelUrl ?? previewUrl;
  const viewerTitle = batchPhotoModel ? `${batchPhotoModel.brand} ${batchPhotoModel.model}` : `${brand} ${model}`;

  useEffect(() => () => {
    if (previewUrl.startsWith('blob:')) URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  useEffect(() => {
    if (viewerSource) void import('@google/model-viewer');
  }, [viewerSource]);

  const resetForm = () => {
    setEditingId(null); setBrand(''); setModel(''); setSlug('');
    setCategory('automobile'); setBodyType('Sedan'); setDefaultFuel('Benzin');
    setDefaultTransmission('Otomatik'); setBaseMarketValue(1_500_000);
    setPreviewUrl(''); setUploadState(''); setErr(''); setMsg('');
  };

  const upload3d = async (file: File | null) => {
    if (!file) return;
    setErr(''); setMsg(''); setPreviewUrl(URL.createObjectURL(file));
    try {
      if (!file.name.toLowerCase().endsWith('.glb')) throw new Error('Yalnızca .glb dosyası yüklenebilir.');
      if (file.size > RAW_LIMIT) throw new Error('Ham GLB dosyası en fazla 80 MB olabilir.');
      const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
      const validHeader = header.length === 12
        && header[0] === 0x67 && header[1] === 0x6c && header[2] === 0x54 && header[3] === 0x46
        && new DataView(header.buffer).getUint32(4, true) === 2;
      if (!validHeader) throw new Error('Dosya geçerli bir GLB 2.0 modeli değil.');
      const targetSlug = cleanSlug(slug.trim() || `${brand}-${model}`);
      if (targetSlug.length < 2) throw new Error('Önce marka/model veya geçerli bir slug gir.');

      setUploadState(`Ham model yükleniyor (${formatBytes(file.size)})…`);
      const { uploadUrl, token } = await genUploadUrl({ purpose: 'vehicle_model', targetKey: targetSlug });
      const storageId = await uploadBlobWithTimeout(uploadUrl, file, 'model/gltf-binary', 60_000);

      setUploadState('Sunucuda doğrulanıyor ve WebP 1024 standardına sıkıştırılıyor…');
      const result = await optimizeModel({ slug: targetSlug, rawStorageId: storageId, uploadToken: token, originalFileName: file.name });
      setSlug(result.slug); setPreviewUrl(result.url);
      const savedPercent = result.originalSize > 0 ? Math.max(0, Math.round((1 - result.optimizedSize / result.originalSize) * 100)) : 0;
      setUploadState(`Hazır ✓ ${formatBytes(result.originalSize)} → ${formatBytes(result.optimizedSize)} (%${savedPercent} küçüldü) · ${result.meshCount} mesh · WebP 1024`);
    } catch (error) {
      setUploadState(''); setErr(error instanceof Error ? error.message : '3D yükleme başarısız.');
    }
  };

  const setPhotos = useMutation(api.catalog.setPhotos);

  const capturePhotos = async (modelId: Id<'vehicleCatalog'>, onProgress: (done: number) => void) => {
    if (!viewerRef.current) throw new Error('3D fotoğraf alanı hazırlanamadı.');
    const angles = [
      '45deg 75deg 115%',
      '-45deg 75deg 115%',
      '135deg 75deg 115%',
      '-135deg 75deg 115%',
    ];
    let done = 0;
    const storageIds: Id<'_storage'>[] = [];
    for (const angle of angles) {
      viewerRef.current.cameraOrbit = angle;
      await new Promise((resolve) => setTimeout(resolve, 600));
      const blob = await viewerRef.current.toBlob({ idealAspect: true });
      if (!blob) throw new Error('Fotoğraf alınamadı.');

      const image = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Fotoğraf tuvali oluşturulamadı.');
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      image.close();
      const finalBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
      if (!finalBlob) throw new Error('WebP oluşturulamadı.');

      const { uploadUrl, token } = await genUploadUrl({ purpose: 'catalog_photo', targetKey: String(modelId) });
      const storageId = await uploadBlobWithTimeout(uploadUrl, finalBlob, 'image/webp');
      await verifyAdminImage({ token, storageId, purpose: 'catalog_photo', targetKey: String(modelId) });
      storageIds.push(storageId);
      done += 1;
      onProgress(done);
    }
    await setPhotos({ id: modelId, storageIds });
  };

  const waitForViewer = async (source: string, onWaiting: (seconds: number) => void) => {
    // React'in sıradaki model-viewer kaynağını DOM'a yazmasına fırsat ver.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    const viewer = viewerRef.current;
    if (!viewer) throw new Error('3D fotoğraf alanı hazırlanamadı.');

    // Aynı bileşen ardışık modellerde yeniden kullanıldığı için kaynağı doğrudan da eşitle.
    if (viewer.getAttribute?.('src') !== source) viewer.src = source;
    if (viewer.loaded) {
      await new Promise((resolve) => setTimeout(resolve, 350));
      return;
    }

    await new Promise<void>((resolve, reject) => {
      let elapsed = 0;
      const cleanup = () => {
        clearInterval(progressTimer);
        clearTimeout(timeout);
        viewer.removeEventListener('load', loaded);
        viewer.removeEventListener('error', failed);
      };
      const loaded = () => {
        cleanup();
        window.setTimeout(resolve, 350);
      };
      const failed = () => {
        cleanup();
        reject(new Error('3D model açılamadı.'));
      };
      const progressTimer = window.setInterval(() => {
        elapsed += 1;
        onWaiting(elapsed);
      }, 1_000);
      const timeout = window.setTimeout(() => {
        cleanup();
        reject(new Error('3D model 12 saniye içinde açılamadı.'));
      }, 12_000);
      viewer.addEventListener('load', loaded, { once: true });
      viewer.addEventListener('error', failed, { once: true });

      // Olay dinleyicileri eklenirken model yüklenmiş olabilir.
      if (viewer.loaded) loaded();
    });
  };

  const autoCapturePhotos = async (modelId: Id<'vehicleCatalog'>) => {
    setAutoPhotoStatus('Otomatik fotoğraflar çekiliyor (0/4)...');
    try {
      await capturePhotos(modelId, (done) => setAutoPhotoStatus(`Otomatik fotoğraflar çekiliyor (${done}/4)...`));
      setAutoPhotoStatus('Otomatik fotoğraflar başarıyla kaydedildi ✓');
      setTimeout(() => setAutoPhotoStatus(''), 3000);
    } catch (e) {
      console.error(e);
      setAutoPhotoStatus('Otomatik fotoğraf çekimi başarısız oldu.');
    }
  };

  const captureAllMissingPhotos = async () => {
    if (batchPhotoBusy) return;
    const missing = catalog.filter((item): item is typeof item & { modelUrl: string } => item.photos.length === 0 && Boolean(item.modelUrl));
    const unavailable = catalog.filter((item) => item.photos.length === 0 && !item.modelUrl);
    if (missing.length === 0) {
      setBatchPhotoStatus(unavailable.length > 0
        ? `${unavailable.length} modelin 3D dosyası bulunamadığı için fotoğraf çekilemiyor.`
        : 'Fotoğrafı eksik model kalmadı ✓');
      return;
    }

    stopBatchPhotosRef.current = false;
    setBatchPhotoBusy(true);
    setErr('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    let completed = 0;
    const failed: string[] = [];
    try {
      for (const item of missing) {
        if (stopBatchPhotosRef.current) break;
        const title = `${item.brand} ${item.model}`;
        setBatchPhotoModel({ id: item.id, brand: item.brand, model: item.model, modelUrl: item.modelUrl });
        setBatchPhotoStatus(`${completed + 1}/${missing.length} · ${title} hazırlanıyor…`);
        try {
          await waitForViewer(item.modelUrl, (seconds) => {
            setBatchPhotoStatus(`${completed + 1}/${missing.length} · ${title} hazırlanıyor… ${seconds} sn`);
          });
          await capturePhotos(item.id, (photoDone) => {
            setBatchPhotoStatus(`${completed + 1}/${missing.length} · ${title} · fotoğraf ${photoDone}/4`);
          });
          completed += 1;
        } catch (error) {
          console.error(error);
          failed.push(title);
        }
      }
    } finally {
      const stopped = stopBatchPhotosRef.current;
      setBatchPhotoModel(null);
      setBatchPhotoBusy(false);
      if (stopped) {
        setBatchPhotoStatus(`İşlem durduruldu. ${completed}/${missing.length} model tamamlandı.`);
      } else if (failed.length > 0) {
        setBatchPhotoStatus(`${completed}/${missing.length} model tamamlandı. Çekilemeyen: ${failed.join(', ')}`);
      } else {
        setBatchPhotoStatus(`${completed} modelin fotoğrafları tamamlandı ✓${unavailable.length > 0 ? ` · 3D dosyası olmayan ${unavailable.length} model atlandı.` : ''}`);
      }
    }
  };

  const save = async () => {
    setErr(''); setMsg(''); setBusy(true); setAutoPhotoStatus('');
    try {
      const savedModelId = await addModel({ id: editingId ?? undefined, brand, model, model3d: slug, category, bodyType, defaultFuel, defaultTransmission, baseMarketValue: Number(baseMarketValue) });
      setMsg(`${brand} ${model} ${editingId ? 'güncellendi' : 'kataloğa eklendi'} ✓`);
      
      if (previewUrl && savedModelId) {
        await autoCapturePhotos(savedModelId);
      }

      if (!editingId) { setBrand(''); setModel(''); setSlug(''); setPreviewUrl(''); setUploadState(''); }
    } catch (error) { setErr(error instanceof Error ? error.message : 'Kaydedilemedi.'); }
    finally { setBusy(false); }
  };

  const beginEdit = (item: (typeof catalog)[number]) => {
    setEditingId(item.id); setBrand(item.brand); setModel(item.model); setSlug(item.model3d);
    setCategory(item.category); setBodyType(item.bodyType); setDefaultFuel(item.defaultFuel);
    setDefaultTransmission(item.defaultTransmission); setBaseMarketValue(item.baseMarketValue);
    setPreviewUrl(item.modelUrl ?? '');
    setUploadState(item.optimizedSize ? `Kayıtlı model: ${formatBytes(item.optimizedSize)} · ${item.optimization ?? 'optimize'}` : 'Kayıtlı model seçildi.');
    setMsg(''); setErr(''); window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const deleteCatalogModel = async (id: Id<'vehicleCatalog'>, title: string) => {
    if (!window.confirm(`${title} katalogdan silinsin mi? Kullanımdaki araçların 3D dosyası korunur.`)) return;
    setErr('');
    try {
      const result = await removeModel({ id });
      if (editingId === id) resetForm();
      setMsg(result.modelFileRemoved ? `${title} ve kullanılmayan 3D dosyası silindi.` : `${title} silindi; kullanımda olan 3D dosyası korundu.`);
    } catch (error) { setErr(error instanceof Error ? error.message : 'Model silinemedi.'); }
  };

  const uploadPhotos = async (files: FileList | null) => {
    if (!files || !photoModelId) return;
    setPhotoBusy(`0/${files.length}`); setErr('');
    let done = 0;
    for (const file of Array.from(files)) {
      try {
        const { uploadUrl, token } = await genUploadUrl({ purpose: 'catalog_photo', targetKey: String(photoModelId) });
        const storageId = await uploadBlobWithTimeout(uploadUrl, file, file.type || 'image/jpeg');
        await verifyAdminImage({ token, storageId, purpose: 'catalog_photo', targetKey: String(photoModelId) });
        await addPhoto({ id: photoModelId, storageId });
        done += 1; setPhotoBusy(`${done}/${files.length}`);
      } catch (error) { setErr(error instanceof Error ? error.message : 'Bir fotoğraf yüklenemedi.'); }
    }
    setPhotoBusy('');
  };

  const doImport = async () => {
    setImportMsg('İçe aktarılıyor…');
    try { const result = await importDefaults({}); setImportMsg(`${result.added} model eklendi (toplam varsayılan: ${result.total}).`); }
    catch (error) { setImportMsg(error instanceof Error ? error.message : 'İçe aktarma başarısız.'); }
  };

  return <>
    <section className="card form">
      <div className="dmg-head"><h2>{editingId ? 'Katalog Modelini Düzenle' : 'Yeni Katalog Modeli'}</h2>{editingId ? <button className="btn" onClick={resetForm}>Yeni modele geç</button> : null}</div>
      <div className="row2">
        <div className="field"><label>Marka</label><input value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Renoo" /></div>
        <div className="field"><label>Model</label><input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Klio" /></div>
      </div>
      <div className="row3">
        <div className="field"><label>Kategori</label><select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map((value) => <option key={value}>{value}</option>)}</select></div>
        <div className="field"><label>Kasa</label><select value={bodyType} onChange={(event) => setBodyType(event.target.value)}>{BODY_TYPES.map((value) => <option key={value}>{value}</option>)}</select></div>
        <div className="field"><label>Baz piyasa değeri (₺)</label><input type="number" value={baseMarketValue} onChange={(event) => setBaseMarketValue(Number(event.target.value))} /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Varsayılan yakıt</label><select value={defaultFuel} onChange={(event) => setDefaultFuel(event.target.value)}>{FUELS.map((value) => <option key={value}>{value}</option>)}</select></div>
        <div className="field"><label>Varsayılan vites</label><select value={defaultTransmission} onChange={(event) => setDefaultTransmission(event.target.value)}>{TRANSMISSIONS.map((value) => <option key={value}>{value}</option>)}</select></div>
      </div>

      <h2 style={{ marginTop: 18 }}>3D Model (.glb)</h2>
      <p className="hint">Yeni yüklemeler GLB 2.0 doğrulamasından geçer; dokular WebP 1024'e çevrilir ve çıktı 12 MB'ı aşamaz. Draco kullanılmadığı için mobil uyumluluk korunur.</p>
      <div className="row2">
        <div className="field"><label>Slug (boşsa marka-model)</label><input value={slug} onChange={(event) => setSlug(cleanSlug(event.target.value))} placeholder="renoo-klio" /></div>
        <div className="field"><label>Ham GLB (en fazla 80 MB)</label><input type="file" accept=".glb,model/gltf-binary" onChange={(event) => void upload3d(event.target.files?.[0] ?? null)} /></div>
      </div>
      {batchPhotoModel ? <p className="ok">Toplu çekim: {batchPhotoModel.brand} {batchPhotoModel.model}</p> : null}
      {viewerSource ? <div style={{ height: 360, border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: '#FFFFFF', marginBottom: 16 }}>
        <model-viewer ref={viewerRef} src={viewerSource} alt={`${viewerTitle} 3D önizleme`} camera-controls auto-rotate={batchPhotoBusy ? undefined : true} shadow-intensity="1" exposure="1" style={{ width: '100%', height: '100%', backgroundColor: '#FFFFFF' }} />
      </div> : null}
      {uploadState ? <p className="ok">{uploadState}</p> : null}
      {autoPhotoStatus ? <p className="ok">{autoPhotoStatus}</p> : null}
      {err ? <p className="error">{err}</p> : null}{msg ? <p className="ok">{msg}</p> : null}
      <button className="btn primary big" disabled={busy || !brand || !model || !slug || uploadState.includes('…')} onClick={() => void save()}>{busy ? 'Kaydediliyor…' : editingId ? 'Değişiklikleri Kaydet' : 'Katalog Modelini Kaydet'}</button>
    </section>

    <section className="card">
      <div className="dmg-head">
        <h2>Kayıtlı Modeller ({catalog.length}{catalogPage.status === 'CanLoadMore' ? '+' : ''})</h2>
        <div className="actions" style={{ marginTop: 0 }}>
          {batchPhotoBusy
            ? <button className="btn danger" onClick={() => { stopBatchPhotosRef.current = true; }}>Çekimi durdur</button>
            : <button className="btn primary" style={{ marginTop: 0, height: 42 }} disabled={catalogPage.status === 'LoadingFirstPage' || missingPhotoCount === 0} onClick={() => void captureAllMissingPhotos()}>Yüklenenlerde eksik fotoğrafları tamamla ({missingPhotoCount})</button>}
          <button className="btn" disabled={batchPhotoBusy} onClick={() => void doImport()}>Mevcut katalogu içe aktar (48)</button>
        </div>
      </div>
      {batchPhotoStatus ? <p className={batchPhotoStatus.includes('Çekilemeyen') ? 'error' : 'ok'}>{batchPhotoStatus}</p> : null}
      {importMsg ? <p className="muted">{importMsg}</p> : null}
      <div className="filterbar" style={{ marginBottom: 14 }}>
        <div className="search-box grow"><input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Marka veya model ara" /></div>
      </div>
      {catalogPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : catalog.length === 0 ? <p className="muted">Henüz model yok.</p> : <table className="tbl">
        <thead><tr><th>Marka / Model</th><th>3D</th><th>Kategori</th><th>Foto</th><th>İşlem</th></tr></thead>
        <tbody>{catalog.map((item) => <tr key={item.id}>
          <td>{item.brand} {item.model}</td><td><span className="muted">{item.model3d}</span><br /><small>{formatBytes(item.optimizedSize)} · {item.optimization ?? 'eski kayıt'}</small></td>
          <td>{item.category}</td><td>{item.photos.length} 📷</td><td><button className="btn" onClick={() => beginEdit(item)}>Düzenle</button>{' '}<button className="btn" onClick={() => void deleteCatalogModel(item.id, `${item.brand} ${item.model}`)}>Sil</button></td>
        </tr>)}</tbody>
      </table>}
      {catalogPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => catalogPage.loadMore(40)}>Daha fazla model yükle</button> : null}
      {catalogPage.status === 'LoadingMore' ? <p className="muted">Daha fazla model yükleniyor…</p> : null}
    </section>

    <section className="card">
      <div className="dmg-head">
        <div><h2>3D Dosya Kayıtları ({modelFilePage.results.length}{modelFilePage.status === 'CanLoadMore' ? '+' : ''})</h2><p className="hint">Aynı slug ile yeni GLB yüklediğinde dosya güvenle değiştirilir ve mobil cache yeni sürümü indirir.</p></div>
      </div>
      <div className="filterbar" style={{ marginBottom: 14 }}>
        <div className="search-box grow"><input value={modelFileSearch} onChange={(event) => setModelFileSearch(event.target.value)} placeholder="3D slug ara" /></div>
      </div>
      {modelFilePage.status === 'LoadingFirstPage' ? <p className="muted">3D kayıtları yükleniyor…</p> : modelFilePage.results.length === 0 ? <p className="muted">3D dosya kaydı bulunamadı.</p> : <table className="tbl">
        <thead><tr><th>Slug</th><th>Boyut</th><th>Optimizasyon</th><th>Güncelleme</th><th>Önizleme</th></tr></thead>
        <tbody>{modelFilePage.results.map((item) => <tr key={item.slug}>
          <td><strong>{item.slug}</strong></td>
          <td>{formatBytes(item.optimizedSize)}<small>{item.originalSize ? `Ham: ${formatBytes(item.originalSize)}` : 'Ham boyut yok'}</small></td>
          <td>{item.optimization ?? 'Eski kayıt'}</td>
          <td>{new Date(item.updatedAt).toLocaleString('tr-TR')}</td>
          <td>{item.url ? <button className="btn" onClick={() => { setSlug(item.slug); setPreviewUrl(item.url ?? ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Aç / değiştir</button> : <span className="muted">Dosya yok</span>}</td>
        </tr>)}</tbody>
      </table>}
      {modelFilePage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => modelFilePage.loadMore(40)}>Daha fazla 3D kaydı yükle</button> : null}
      {modelFilePage.status === 'LoadingMore' ? <p className="muted">Daha fazla 3D kaydı yükleniyor…</p> : null}
    </section>

    <section className="card form">
      <h2>Model Fotoğrafları</h2><p className="hint">Modele fotoğraf yükle; araç/ilan üretirken otomatik eklenir.</p>
      <div className="field"><label>Model</label><select value={photoModelId} onChange={(event) => setPhotoModelId(event.target.value as Id<'vehicleCatalog'> | '')}>
        <option value="">— model seç —</option>{catalog.map((item) => <option key={item.id} value={item.id}>{item.brand} {item.model} ({item.photos.length} foto)</option>)}
      </select></div>
      {photoModel ? <>
        <div className="field"><label>Fotoğraf ekle</label><input type="file" accept="image/*" multiple onChange={(event) => void uploadPhotos(event.target.files)} /></div>
        {photoBusy ? <p className="muted">Yükleniyor {photoBusy}…</p> : null}
        <div className="photo-grid">{photoModel.photos.length === 0 ? <p className="muted">Bu modelde henüz foto yok.</p> : photoModel.photos.map((photo) => <div key={photo.id} className="photo-thumb">
          {photo.url ? <img src={photo.url} alt="" /> : null}<button className="photo-del" onClick={() => void removePhoto({ id: photoModel.id, storageId: photo.id })}>✕</button>
        </div>)}</div>
      </> : null}
    </section>
  </>;
}
