import { supports } from '../../shared/serverCapabilities';
import { useState } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { collectionKeyFor } from '../../shared/tkCollectionKey';

export function TkCollectibles() {
  const server = useQuery(api.releaseFeatures.publicState, {});
  const canEdit = supports(server, 'collectibleEditing');
  const [search, setSearch] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [price, setPrice] = useState(100);
  const [stock, setStock] = useState(100);
  const [requiredSeals, setRequiredSeals] = useState(0);
  const [year, setYear] = useState(new Date().getFullYear());
  const [marketValue, setMarketValue] = useState(0);
  const [editing, setEditing] = useState<{ id: string; price: number; stock: number; requiredSeals: number; year: number; marketValue: number } | null>(null);
  const [sourceCreator, setSourceCreator] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceLicense, setSourceLicense] = useState('');
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const catalog = usePaginatedQuery(api.catalog.listPaged, { search: search.trim() || undefined }, { initialNumItems: 40 });
  const offers = usePaginatedQuery(api.tkOffers.adminListPaged, {}, { initialNumItems: 40 });
  const create = useMutation(api.tkOffers.createCollectible);
  const updateCollectible = useMutation(api.tkOffers.updateCollectible);
  const updateOfferPublication = useMutation(api.tkOffers.setPublished);
  const deleteOffer = useMutation(api.tkOffers.deleteCollectible);
  const selected = catalog.results.find(model => model.id === catalogId);
  const existing = selected && offers.results.find(offer => offer.collectibleOnly &&
    offer.collectionKey === collectionKeyFor(selected.brand, selected.model, 'tk-collection'));

  const submit = async () => {
    if (!server || !selected || busy || existing) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const sourceCredit = sourceCreator.trim() && sourceUrl.trim() && sourceLicense.trim()
        ? { creator: sourceCreator.trim(), url: sourceUrl.trim(), license: sourceLicense.trim() } : undefined;
      await create({ catalogId: selected.id, price, stock, requiredSeals, published, year, ...(canEdit ? { marketValue } : {}), sourceCredit });
      setMessage(`${selected.brand} ${selected.model} koleksiyon serisi oluşturuldu. İlk alıcı 00001 numarasını alacak.`);
      setCatalogId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Seri oluşturulamadı.');
    } finally { setBusy(false); }
  };

  return <div className="tk-collectibles-page">
    <section className="card form">
      <h2>TK Jetonu koleksiyon modelleri</h2>
      <p className="muted">Katalogdaki marka ve modeli seç. Seri numarası satın alma sırasına göre 00001’den başlar.{canEdit && ' Piyasa değeri 0 bırakılabilir.'}</p>
      <div className="field"><label htmlFor="collectible-search">Marka veya model ara</label><input id="collectible-search" value={search} onChange={event => { setSearch(event.target.value); setCatalogId(''); }} placeholder="Örn. BMV 116i" /></div>
      <div className="field"><label htmlFor="collectible-model">Katalog modeli</label><select id="collectible-model" value={catalogId} onChange={event => setCatalogId(event.target.value)}>
        <option value="">— Marka / model seç —</option>
        {catalog.results.map(model => <option key={model.id} value={model.id}>{model.brand} · {model.model}{!model.photos.length ? ' (fotoğraf gerekli)' : ''}</option>)}
      </select></div>
      {catalog.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => catalog.loadMore(40)}>Daha fazla model yükle</button> : null}
      {selected && !selected.photos.length ? <p className="error">Bu modele önce katalog fotoğrafı ekle.</p> : null}
      {existing ? <p className="error" role="alert">Bu modelin koleksiyon serisi zaten var: {existing.name}.{canEdit && ' Aşağıdaki Düzenle düğmesini kullanabilirsiniz.'}</p> : null}
      {selected?.photos[0]?.url ? <img className="collectible-preview" src={selected.photos[0].url} alt={`${selected.brand} ${selected.model}`} /> : null}
      <div className="collectible-fields">
        <div className="field"><label htmlFor="collectible-price">TK Jetonu fiyatı</label><input id="collectible-price" type="number" min="1" max="100000" value={price} onChange={event => setPrice(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="collectible-stock">Seri adedi</label><input id="collectible-stock" type="number" min="1" max="99999" value={stock} onChange={event => setStock(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="collectible-seals">Gerekli mühür</label><input id="collectible-seals" type="number" min="0" max="100" value={requiredSeals} onChange={event => setRequiredSeals(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="collectible-year">Model yılı</label><input id="collectible-year" type="number" min="1886" max={new Date().getFullYear() + 1} value={year} onChange={event => setYear(Number(event.target.value))} /></div>
        {canEdit && <div className="field"><label htmlFor="collectible-value">Piyasa değeri (₺)</label><input id="collectible-value" type="number" min="0" max="10000000000" value={marketValue} onChange={event => setMarketValue(Number(event.target.value))} /></div>}
      </div>
      <div className="collectible-fields">
        <div className="field"><label htmlFor="collectible-creator">3D model sanatçısı</label><input id="collectible-creator" value={sourceCreator} onChange={event => setSourceCreator(event.target.value)} placeholder="Örn. Lionsharp Studios" /></div>
        <div className="field"><label htmlFor="collectible-license">Lisans</label><input id="collectible-license" value={sourceLicense} onChange={event => setSourceLicense(event.target.value)} placeholder="Örn. CC BY 4.0" /></div>
      </div>
      <div className="field"><label htmlFor="collectible-source-url">3D model kaynak bağlantısı</label><input id="collectible-source-url" type="url" value={sourceUrl} onChange={event => setSourceUrl(event.target.value)} placeholder="https://sketchfab.com/..." /></div>
      <label className="collectible-publish"><input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} /> Oluşturunca mağazada yayınla</label>
      <button className="btn primary" type="button" disabled={!server || busy || Boolean(existing) || !selected?.photos.length || !Number.isSafeInteger(price) || price < 1 || price > 100000 || !Number.isSafeInteger(stock) || stock < 1 || stock > 99999 || !Number.isSafeInteger(requiredSeals) || requiredSeals < 0 || requiredSeals > 100 || !Number.isSafeInteger(year) || year < 1886 || year > new Date().getFullYear() + 1 || !Number.isSafeInteger(marketValue) || marketValue < 0 || (Boolean(sourceCreator || sourceUrl || sourceLicense) && !(sourceCreator.trim() && sourceUrl.startsWith('https://') && sourceLicense.trim()))} onClick={() => void submit()}>{busy ? 'Kaydediliyor…' : 'Koleksiyon serisi oluştur'}</button>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert" className="error">{error}</p> : null}
    </section>
    <section className="card">
      <h2>Mağaza serileri</h2>
      {!offers.results.length ? <p className="muted">Henüz seri yok.</p> : offers.results.map(offer => <div className="collectible-offer" key={offer.id}>
        <div><strong>{offer.name}</strong><small>{offer.sold}/{offer.stock} satıldı · {offer.price} TK · {offer.requiredSeals} mühür{offer.year != null && <> · {offer.year}</>}{offer.marketValue != null && <> · {offer.marketValue.toLocaleString('tr-TR')} ₺</>}</small></div>
        {canEdit && offer.collectibleOnly ? <button className="btn" type="button" disabled={busy} onClick={() => setEditing({ id: offer.id, price: offer.price, stock: offer.stock, requiredSeals: offer.requiredSeals, year: offer.year, marketValue: offer.marketValue })}>Düzenle</button> : null}
        <button className="btn" type="button" disabled={busy || (offer.sold >= offer.stock && !offer.published)} onClick={() => {
          setBusy(true); setError('');
          void updateOfferPublication({ offerId: offer.id, published: !offer.published })
            .catch(cause => setError(cause instanceof Error ? cause.message : 'Durum değiştirilemedi.'))
            .finally(() => setBusy(false));
        }}>{offer.published ? 'Yayından kaldır' : 'Yayınla'}</button>
        {offer.collectibleOnly ? <button className="btn" type="button" disabled={busy || offer.sold > 0}
          title={offer.sold > 0 ? 'Satış yapılmış seri silinemez' : 'Satışı olmayan seriyi sil'}
          onClick={() => {
            if (!window.confirm(`${offer.name} serisini kalıcı olarak silmek istiyor musunuz?`)) return;
            setBusy(true); setError(''); setMessage('');
            void deleteOffer({ offerId: offer.id })
              .then(() => setMessage(`${offer.name} serisi silindi.`))
              .catch(cause => setError(cause instanceof Error ? cause.message : 'Seri silinemedi.'))
              .finally(() => setBusy(false));
          }}>Sil</button> : null}
      </div>)}
      {canEdit && editing ? <div className="card form" style={{ marginTop: 16 }}>
        <h3>Koleksiyon serisini düzenle</h3>
        <p className="muted">Değişiklikler sonraki satışlara uygulanır. Önceki alıcıların araçları değişmez.</p>
        <div className="collectible-fields">
          {([['price', 'TK fiyatı'], ['stock', 'Toplam adet'], ['requiredSeals', 'Gerekli mühür'], ['year', 'Model yılı'], ['marketValue', 'Piyasa değeri (₺)']] as const).map(([field, label]) =>
            <label className="field" key={field}>{label}<input type="number" min={field === 'stock' || field === 'price' ? 1 : 0} value={editing[field]} onChange={event => setEditing(current => current ? { ...current, [field]: Number(event.target.value) } : null)} /></label>)}
        </div>
        <div style={{ display: 'flex', gap: 8 }}><button className="btn primary" type="button" disabled={busy} onClick={() => {
          setBusy(true); setError(''); setMessage('');
          void updateCollectible({ offerId: editing.id as typeof offers.results[number]['id'], price: editing.price,
            stock: editing.stock, requiredSeals: editing.requiredSeals, year: editing.year, marketValue: editing.marketValue })
            .then(() => { setMessage('Koleksiyon serisi güncellendi.'); setEditing(null); })
            .catch(cause => setError(cause instanceof Error ? cause.message : 'Seri güncellenemedi.'))
            .finally(() => setBusy(false));
        }}>Kaydet</button><button className="btn" type="button" onClick={() => setEditing(null)}>Vazgeç</button></div>
      </div> : null}
      {offers.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => offers.loadMore(40)}>Daha fazla seri göster</button> : null}
    </section>
    <style>{`.tk-collectibles-page{display:grid;gap:16px}.collectible-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.collectible-preview{width:180px;height:120px;object-fit:contain;background:var(--surface-2);border-radius:8px}.collectible-publish{display:flex;align-items:center;gap:8px;margin:14px 0}.collectible-offer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}.collectible-offer small{display:block;margin-top:3px;color:var(--muted)}@media(max-width:600px){.collectible-offer{flex-wrap:wrap}}`}</style>
  </div>;
}
