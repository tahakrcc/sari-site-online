import { supports } from '../../shared/serverCapabilities';
import { VehicleAudioEditor } from '../components/VehicleAudioEditor';
import { useEffect, useState, useRef } from 'react';
import { useAction, useConvex, useMutation, usePaginatedQuery, useQuery } from 'convex/react';

import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { capturePhotoSet, loadAllPhotoModels } from '../lib/catalogPhotoBatch';
import { uploadBlobWithTimeout } from '../lib/upload';

const FUELS = ['Benzin', 'Dizel', 'Hibrit', 'Elektrik', 'Jet A-1'];
const TRANSMISSIONS = ['Otomatik', 'Manuel'];
const EXTRA_BODY_TYPES = [
  'Traktör', 'Kamyon', 'Çekici', 'Adventure', 'Jet Ski', 'Motokros', 'Üç Tekerlekli', 'Sepetli Motosiklet',
  'Uçak', 'Helikopter', 'Deniz Uçağı', 'Katamaran', 'Turboprop', 'Özel Jet',
];
const EXTRA_VALUES = new Set(['airplane', 'helicopter', 'tractor', 'Jet A-1', ...EXTRA_BODY_TYPES]);
const BODY_TYPES = [
  'Sedan', 'Hatchback', 'SUV', 'Pickup', 'Coupe', 'Station', 'Station Wagon',
  'Elektrikli Sedan', 'Elektrikli SUV', 'Naked', 'Sport', 'Touring', 'Day Cruiser',
  'Motoryat', 'RIB', 'Arazi ATV', 'Sport UTV', 'İş UTV', 'Motokaravan', 'Çekme Karavan',
  'Motosiklet', 'Tekne', 'ATV', 'UTV', 'Karavan', 'Klasik', 'Ticari', 'Golf Arabası',
  ...EXTRA_BODY_TYPES,
];
const CATEGORIES = ['automobile', 'suv', 'electric', 'motorcycle', 'marine', 'atv', 'utv', 'caravan', 'classic', 'commercial', 'airplane', 'helicopter', 'tractor'];
const RAW_LIMIT = 80 * 1024 * 1024;

type BatchPhotoModel = {
  id: Id<'vehicleCatalog'>;
  brand: string;
  model: string;
  model3d: string;
  modelUrl: string;
};

const formatBytes = (bytes?: number) => bytes == null ? '—' : `${(bytes / 1024 / 1024).toFixed(2)} MB`;
const cleanSlug = (value: string) => value.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');

export function AddModel() {
  const server = useQuery(api.releaseFeatures.publicState, {});
  const extended = supports(server, 'extendedCatalog');
  const convex = useConvex();
  const batchLock = useRef(false);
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
  const [tkCollectibleExclusive, setTkCollectibleExclusive] = useState(false);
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
  const [confirmPhotoRefresh, setConfirmPhotoRefresh] = useState(false);
  const viewerRef = useRef<any>(null);
  const stopBatchPhotosRef = useRef(false);
  useEffect(() => () => { stopBatchPhotosRef.current = true; }, []);
  const photoModel = catalog.find((item) => item.id === photoModelId);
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
    setCategory('automobile'); setBodyType('Sedan'); setDefaultFuel('Benzin'); setTkCollectibleExclusive(false);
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

  const capturePhotos = async (modelId: Id<'vehicleCatalog'>, model3d: string, onProgress: (done: number) => void) => {
    if (!viewerRef.current) throw new Error('3D fotoğraf alanı hazırlanamadı.');
    // The catamaran has a tall mast and a wide hull, so the standard framing
    // clips its lower edge in the saved landscape thumbnails.
    const distance = model3d === 'lagun-42' ? '185%' : '115%';
    const angles = [
      `45deg 75deg ${distance}`,
      `-45deg 75deg ${distance}`,
      `135deg 75deg ${distance}`,
      `-135deg 75deg ${distance}`,
    ];
    const viewer = viewerRef.current;
    await capturePhotoSet(angles, async (angle) => {
      if (viewerRef.current !== viewer) throw new Error('Çekim sırasında model değişti.');
      viewer.cameraOrbit = angle;
      viewer.jumpCameraToGoal();
      await new Promise((resolve) => setTimeout(resolve, 600));
      const blob = await viewer.toBlob({ idealAspect: true });
      if (!blob) throw new Error('Fotoğraf alınamadı.');

      const image = await createImageBitmap(blob);
      const canvas = document.createElement('canvas');
      canvas.width = model3d === 'lagun-42' ? Math.max(image.width, Math.ceil(image.height * 1.5)) : image.width;
      canvas.height = image.height;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Fotoğraf tuvali oluşturulamadı.');
      context.fillStyle = '#FFFFFF';
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, Math.floor((canvas.width - image.width) / 2), 0);
      image.close();
      const finalBlob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));
      if (!finalBlob) throw new Error('WebP oluşturulamadı.');

      const { uploadUrl, token } = await genUploadUrl({ purpose: 'catalog_photo', targetKey: String(modelId) });
      const storageId = await uploadBlobWithTimeout(uploadUrl, finalBlob, 'image/webp');
      await verifyAdminImage({ token, storageId, purpose: 'catalog_photo', targetKey: String(modelId) });
      return storageId;
    }, (storageIds) => setPhotos({ id: modelId, storageIds }),
    () => stopBatchPhotosRef.current, onProgress);
  };

  const waitForViewer = async (source: string, onWaiting: (seconds: number) => void) => {
    await import('@google/model-viewer');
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
      await capturePhotos(modelId, slug, (done) => setAutoPhotoStatus(`Otomatik fotoğraflar çekiliyor (${done}/4)...`));
      setAutoPhotoStatus('Otomatik fotoğraflar başarıyla kaydedildi ✓');
      setTimeout(() => setAutoPhotoStatus(''), 3000);
    } catch (e) {
      console.error(e);
      setAutoPhotoStatus('Otomatik fotoğraf çekimi başarısız oldu.');
    }
  };

  const captureCatalogPhotos = async (all: boolean, selectedId?: Id<'vehicleCatalog'>) => {
    if (batchLock.current || busy || photoBusy || uploadState.includes('…')) return;
    setConfirmPhotoRefresh(false);
    batchLock.current = true;
    stopBatchPhotosRef.current = false;
    setBatchPhotoBusy(true);
    setErr('');
    let completed = 0;
    let total = 0;
    const failed: string[] = [];
    try {
      setBatchPhotoStatus('Tüm katalog yükleniyor…');
      const catalogItems = await loadAllPhotoModels(
        (cursor) => convex.query(api.catalog.listPaged, { paginationOpts: { cursor, numItems: 40 } }),
        () => stopBatchPhotosRef.current,
        (count) => setBatchPhotoStatus(`Tüm katalog yükleniyor… ${count} model`),
      );
      const items = selectedId
        ? catalogItems.filter((item) => item.id === selectedId)
        : all ? catalogItems : catalogItems.filter((item) => item.photos.length === 0);
      const models = items.filter((item): item is typeof item & { modelUrl: string } => Boolean(item.modelUrl));
      const unavailable = items.filter((item) => !item.modelUrl);
      total = models.length;
      window.scrollTo({ top: 0, behavior: 'smooth' });
      for (const [index, item] of models.entries()) {
        if (stopBatchPhotosRef.current) break;
        const title = `${item.brand} ${item.model}`;
        setBatchPhotoModel({ id: item.id, brand: item.brand, model: item.model, model3d: item.model3d, modelUrl: item.modelUrl });
        setBatchPhotoStatus(`${index + 1}/${total} · ${title} hazırlanıyor…`);
        try {
          await waitForViewer(item.modelUrl, (seconds) => {
            setBatchPhotoStatus(`${index + 1}/${total} · ${title} hazırlanıyor… ${seconds} sn`);
          });
          await capturePhotos(item.id, item.model3d, (done) => {
            setBatchPhotoStatus(`${index + 1}/${total} · ${title} · fotoğraf ${done}/4`);
          });
          completed += 1;
        } catch (error) {
          if (stopBatchPhotosRef.current) break;
          console.error(error);
          failed.push(`${title}: ${error instanceof Error ? error.message : 'Çekim başarısız'}`);
        }
      }
      setBatchPhotoStatus([
        stopBatchPhotosRef.current ? `İşlem durduruldu. ${completed}/${total} model tamamlandı.` : `${completed}/${total} modelin fotoğrafları yenilendi.`,
        failed.length ? `Çekilemeyen (eski fotoğrafları korundu): ${failed.join(', ')}` : '',
        unavailable.length ? `3D dosyası olmayanlar: ${unavailable.map((item) => `${item.brand} ${item.model}`).join(', ')}` : '',
      ].filter(Boolean).join(' · '));
    } catch (error) {
      setBatchPhotoStatus(`Çekilemeyen: ${error instanceof Error ? error.message : 'Katalog yüklenemedi.'}`);
    } finally {
      setBatchPhotoModel(null);
      setBatchPhotoBusy(false);
      batchLock.current = false;
    }
  };

  const allowed = (value: string) => extended || !EXTRA_VALUES.has(value);
  const unsupported = !allowed(category) || !allowed(bodyType) || !allowed(defaultFuel);
  const save = async () => {
    if (unsupported || !server) return;
    stopBatchPhotosRef.current = false;
    setErr(''); setMsg(''); setBusy(true); setAutoPhotoStatus('');
    try {
      const savedModelId = await addModel({ id: editingId ?? undefined, brand, model, model3d: slug, category, bodyType, defaultFuel, defaultTransmission, baseMarketValue: Number(baseMarketValue), tkCollectibleExclusive });
      setMsg(`${brand} ${model} ${editingId ? 'güncellendi' : 'kataloğa eklendi'} ✓`);

      if (previewUrl && savedModelId) {
        await autoCapturePhotos(savedModelId);
      }

      if (!editingId) { setBrand(''); setModel(''); setSlug(''); setPreviewUrl(''); setUploadState(''); setTkCollectibleExclusive(false); }
    } catch (error) { setErr(error instanceof Error ? error.message : 'Kaydedilemedi.'); }
    finally { setBusy(false); }
  };

  const beginEdit = (item: (typeof catalog)[number]) => {
    setEditingId(item.id); setBrand(item.brand); setModel(item.model); setSlug(item.model3d);
    setCategory(item.category); setBodyType(item.bodyType); setDefaultFuel(item.defaultFuel);
    setDefaultTransmission(item.defaultTransmission); setBaseMarketValue(item.baseMarketValue);
    setTkCollectibleExclusive(item.tkCollectibleExclusive ?? false);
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
      setMsg(result.modelFileRemoved ? `${title} ve kullanılmayan 3D dosyası silindi.` : `${title} silindi; 3D dosyası mevcut kullanımlar için korundu.`);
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
    <fieldset className="card form" disabled={batchPhotoBusy} style={{ minWidth: 0 }}>
      <div className="dmg-head"><h2>{editingId ? 'Katalog Modelini Düzenle' : 'Yeni Katalog Modeli'}</h2>{editingId ? <button className="btn" onClick={resetForm}>Yeni modele geç</button> : null}</div>
      <div className="row2">
        <div className="field"><label>Marka</label><input value={brand} onChange={(event) => setBrand(event.target.value)} placeholder="Renoo" /></div>
        <div className="field"><label>Model</label><input value={model} onChange={(event) => setModel(event.target.value)} placeholder="Klio" /></div>
      </div>
      <div className="row3">
        <div className="field"><label>Kategori</label><select value={category} onChange={(event) => setCategory(event.target.value)}>{CATEGORIES.map((value) => <option key={value} disabled={!allowed(value)}>{value}</option>)}</select></div>
        <div className="field"><label>Kasa</label><select value={bodyType} onChange={(event) => setBodyType(event.target.value)}>{BODY_TYPES.map((value) => <option key={value} disabled={!allowed(value)}>{value}</option>)}</select></div>
        <div className="field"><label>Baz piyasa değeri (₺)</label><input type="number" value={baseMarketValue} onChange={(event) => setBaseMarketValue(Number(event.target.value))} /></div>
      </div>
      <div className="row2">
        <div className="field"><label>Varsayılan yakıt</label><select value={defaultFuel} onChange={(event) => setDefaultFuel(event.target.value)}>{FUELS.map((value) => <option key={value} disabled={!allowed(value)}>{value}</option>)}</select></div>
        <div className="field"><label>Varsayılan vites</label><select value={defaultTransmission} onChange={(event) => setDefaultTransmission(event.target.value)}>{TRANSMISSIONS.map((value) => <option key={value}>{value}</option>)}</select></div>
      </div>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12 }}><input type="checkbox" checked={tkCollectibleExclusive} onChange={event => setTkCollectibleExclusive(event.target.checked)} /> Yalnızca TK koleksiyon mağazasında satılsın</label>

      <h2 style={{ marginTop: 18 }}>3D Model (.glb)</h2>
      <p className="hint">Yeni yüklemeler GLB 2.0 doğrulamasından geçer; dokular WebP 1024'e çevrilir ve çıktı 12 MB'ı aşamaz. Draco kullanılmadığı için mobil uyumluluk korunur.</p>
      <div className="row2">
        <div className="field"><label>Slug (boşsa marka-model)</label><input value={slug} onChange={(event) => setSlug(cleanSlug(event.target.value))} placeholder="renoo-klio" /></div>
        <div className="field"><label>Ham GLB (en fazla 80 MB)</label><input type="file" accept=".glb,model/gltf-binary" onChange={(event) => void upload3d(event.target.files?.[0] ?? null)} /></div>
      </div>
      {batchPhotoBusy ? <p role="status">{batchPhotoStatus}</p> : null}
      {batchPhotoModel ? <p className="ok">Toplu çekim: {batchPhotoModel.brand} {batchPhotoModel.model}</p> : null}
      {viewerSource ? <div style={{ height: 360, border: '1px solid var(--line)', borderRadius: 12, overflow: 'hidden', background: '#FFFFFF', marginBottom: 16 }}>
        <model-viewer key={batchPhotoModel ? batchPhotoModel.id : viewerSource} ref={viewerRef} src={viewerSource} alt={`${viewerTitle} 3D önizleme`} camera-controls={batchPhotoBusy ? undefined : true} auto-rotate={batchPhotoBusy || busy ? undefined : true} shadow-intensity="1" exposure="1" style={{ width: '100%', height: '100%', backgroundColor: '#FFFFFF' }} />
      </div> : null}
      {uploadState ? <p className="ok">{uploadState}</p> : null}
      {autoPhotoStatus ? <p className="ok">{autoPhotoStatus}</p> : null}
      {err ? <p className="error">{err}</p> : null}{msg ? <p className="ok">{msg}</p> : null}
      {unsupported && <p className="muted">Sunucu bu araç türü için katalog düzenlemeyi henüz desteklemiyor.</p>}
      <button className="btn primary big" disabled={unsupported || !server || busy || !brand || !model || !slug || uploadState.includes('…')} onClick={() => void save()}>{busy ? 'Kaydediliyor…' : editingId ? 'Değişiklikleri Kaydet' : 'Katalog Modelini Kaydet'}</button>
      {supports(server, 'vehicleAudio') && <VehicleAudioEditor key={slug} car={{ model3d: slug, brand, model, category, defaultFuel }} />}
    </fieldset>

    <section className="card">
      <div className="dmg-head">
        <h2>Kayıtlı Modeller ({catalog.length}{catalogPage.status === 'CanLoadMore' ? '+' : ''})</h2>
        <div className="actions" style={{ marginTop: 0 }}>
          {batchPhotoBusy
            ? <button className="btn danger" onClick={() => { stopBatchPhotosRef.current = true; }}>Çekimi durdur</button>
            : <button className="btn primary" style={{ marginTop: 0, height: 42 }} disabled={busy || Boolean(photoBusy) || uploadState.includes('…') || catalogPage.status === 'LoadingFirstPage'} onClick={() => void captureCatalogPhotos(false)}>Eksik fotoğrafları tamamla</button>}
          {!batchPhotoBusy ? <button className="btn primary" disabled={busy || Boolean(photoBusy) || uploadState.includes('…')} onClick={() => setConfirmPhotoRefresh(true)}>Tüm modellerin fotoğraflarını yeniden çek</button> : null}
          <button className="btn" disabled={batchPhotoBusy} onClick={() => void doImport()}>Mevcut katalogu içe aktar</button>
        </div>
      </div>
      {confirmPhotoRefresh && !batchPhotoBusy ? <div role="group" aria-label="Toplu fotoğraf yenileme onayı" className="card">
        <p>Tüm marka ve modeller için dört yeni fotoğraf çekilecek. Eski fotoğraflar, modelin dört yeni fotoğrafı hazır olduğunda değiştirilecek. Çekim bitene kadar bu sayfayı açık tut.</p>
        <div className="actions">
          <button className="btn primary" disabled={busy || Boolean(photoBusy) || uploadState.includes('…')} onClick={() => void captureCatalogPhotos(true)}>Yeniden çekimi başlat</button>
          <button className="btn" onClick={() => setConfirmPhotoRefresh(false)}>Vazgeç</button>
        </div>
      </div> : null}
      {batchPhotoStatus ? <p className={batchPhotoStatus.includes('Çekilemeyen') ? 'error' : 'ok'}>{batchPhotoStatus}</p> : null}
      {importMsg ? <p className="muted">{importMsg}</p> : null}
      <div className="filterbar" style={{ marginBottom: 14 }}>
        <div className="search-box grow"><input value={catalogSearch} onChange={(event) => setCatalogSearch(event.target.value)} placeholder="Marka veya model ara" /></div>
      </div>
      {catalogPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : catalog.length === 0 ? <p className="muted">Henüz model yok.</p> : <table className="tbl">
        <thead><tr><th>Marka / Model</th><th>3D</th><th>Kategori</th><th>Foto</th><th>İşlem</th></tr></thead>
        <tbody>{catalog.map((item) => <tr key={item.id}>
          <td>{item.brand} {item.model}</td><td><span className="muted">{item.model3d}</span><br /><small>{item.modelUrl
            ? item.optimizedSize == null ? '3D dosyası bağlı · eski kayıtta boyut yok' : `3D dosyası bağlı · ${formatBytes(item.optimizedSize)} · ${item.optimization ?? 'eski kayıt'}`
            : '3D dosyası bulunamadı'}</small></td>
          <td>{item.category}</td><td>{item.photos.length} 📷</td><td><button className="btn" disabled={batchPhotoBusy} onClick={() => beginEdit(item)}>Düzenle</button>{' '}<button className="btn" disabled={batchPhotoBusy} onClick={() => void deleteCatalogModel(item.id, `${item.brand} ${item.model}`)}>Sil</button></td>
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
            <td>{item.optimizedSize == null ? 'Boyut kayıtlı değil' : formatBytes(item.optimizedSize)}<small>{item.originalSize ? `Ham: ${formatBytes(item.originalSize)}` : 'Ham boyut kayıtlı değil'}</small></td>
          <td>{item.optimization ?? 'Eski kayıt'}</td>
          <td>{new Date(item.updatedAt).toLocaleString('tr-TR')}</td>
          <td>{item.url ? <button className="btn" disabled={batchPhotoBusy} onClick={() => { setSlug(item.slug); setPreviewUrl(item.url ?? ''); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Aç / değiştir</button> : <span className="muted">Dosya yok</span>}</td>
        </tr>)}</tbody>
      </table>}
      {modelFilePage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => modelFilePage.loadMore(40)}>Daha fazla 3D kaydı yükle</button> : null}
      {modelFilePage.status === 'LoadingMore' ? <p className="muted">Daha fazla 3D kaydı yükleniyor…</p> : null}
    </section>

    <fieldset className="card form" disabled={batchPhotoBusy} style={{ minWidth: 0 }}>
      <h2>Model Fotoğrafları</h2><p className="hint">Modele fotoğraf yükle; araç/ilan üretirken otomatik eklenir.</p>
      <div className="field"><label>Model</label><select value={photoModelId} onChange={(event) => setPhotoModelId(event.target.value as Id<'vehicleCatalog'> | '')}>
        <option value="">— model seç —</option>{catalog.map((item) => <option key={item.id} value={item.id}>{item.brand} {item.model} ({item.photos.length} foto)</option>)}
      </select></div>
      {photoModel ? <>
        {photoModel.modelUrl ? <button className="btn" type="button" disabled={Boolean(photoBusy)} onClick={() => void captureCatalogPhotos(true, photoModel.id)}>Bu modelin 4 fotoğrafını yeniden çek</button> : null}
        <div className="field"><label>Fotoğraf ekle</label><input type="file" accept="image/*" multiple onChange={(event) => void uploadPhotos(event.target.files)} /></div>
        {photoBusy ? <p className="muted">Yükleniyor {photoBusy}…</p> : null}
        <div className="photo-grid">{photoModel.photos.length === 0 ? <p className="muted">Bu modelde henüz foto yok.</p> : photoModel.photos.map((photo) => <div key={photo.id} className="photo-thumb">
          {photo.url ? <img src={photo.url} alt="" /> : null}<button className="photo-del" onClick={() => void removePhoto({ id: photoModel.id, storageId: photo.id })}>✕</button>
        </div>)}</div>
      </> : null}
    </fieldset>
  </>;
}
