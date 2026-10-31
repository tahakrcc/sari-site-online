import { useState } from 'react';
import { useMutation, usePaginatedQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';

export function TkCollectibles() {
  const [search, setSearch] = useState('');
  const [catalogId, setCatalogId] = useState('');
  const [price, setPrice] = useState(100);
  const [stock, setStock] = useState(100);
  const [requiredSeals, setRequiredSeals] = useState(0);
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const catalog = usePaginatedQuery(api.catalog.listPaged, { search: search.trim() || undefined }, { initialNumItems: 40 });
  const offers = usePaginatedQuery(api.tkOffers.adminListPaged, {}, { initialNumItems: 40 });
  const create = useMutation(api.tkOffers.createCollectible);
  const updateOfferPublication = useMutation(api.tkOffers.setPublished);
  const selected = catalog.results.find(model => model.id === catalogId);

  const submit = async () => {
    if (!selected || busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      await create({ catalogId: selected.id, price, stock, requiredSeals, published });
      setMessage(`${selected.brand} ${selected.model} koleksiyon serisi oluşturuldu. İlk alıcı 00001 numarasını alacak.`);
      setCatalogId('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Seri oluşturulamadı.');
    } finally { setBusy(false); }
  };

  return <div className="tk-collectibles-page">
    <section className="card form">
      <h2>TK Jetonu koleksiyon modelleri</h2>
      <p className="muted">Katalogdaki marka ve modeli seç. Bu serideki araçlar kilometre ve piyasa değeri taşımaz; numara satın alma sırasına göre 00001’den başlar.</p>
      <div className="field"><label htmlFor="collectible-search">Marka veya model ara</label><input id="collectible-search" value={search} onChange={event => { setSearch(event.target.value); setCatalogId(''); }} placeholder="Örn. BMV 116i" /></div>
      <div className="field"><label htmlFor="collectible-model">Katalog modeli</label><select id="collectible-model" value={catalogId} onChange={event => setCatalogId(event.target.value)}>
        <option value="">— Marka / model seç —</option>
        {catalog.results.map(model => <option key={model.id} value={model.id}>{model.brand} · {model.model}{!model.photos.length ? ' (fotoğraf gerekli)' : ''}</option>)}
      </select></div>
      {catalog.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => catalog.loadMore(40)}>Daha fazla model yükle</button> : null}
      {selected && !selected.photos.length ? <p className="error">Bu modele önce katalog fotoğrafı ekle.</p> : null}
      {selected?.photos[0]?.url ? <img className="collectible-preview" src={selected.photos[0].url} alt={`${selected.brand} ${selected.model}`} /> : null}
      <div className="collectible-fields">
        <div className="field"><label htmlFor="collectible-price">TK Jetonu fiyatı</label><input id="collectible-price" type="number" min="1" max="100000" value={price} onChange={event => setPrice(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="collectible-stock">Seri adedi</label><input id="collectible-stock" type="number" min="1" max="99999" value={stock} onChange={event => setStock(Number(event.target.value))} /></div>
        <div className="field"><label htmlFor="collectible-seals">Gerekli mühür</label><input id="collectible-seals" type="number" min="0" max="100" value={requiredSeals} onChange={event => setRequiredSeals(Number(event.target.value))} /></div>
      </div>
      <label className="collectible-publish"><input type="checkbox" checked={published} onChange={event => setPublished(event.target.checked)} /> Oluşturunca mağazada yayınla</label>
      <button className="btn primary" type="button" disabled={busy || !selected?.photos.length || !Number.isSafeInteger(price) || price < 1 || price > 100000 || !Number.isSafeInteger(stock) || stock < 1 || stock > 99999 || !Number.isSafeInteger(requiredSeals) || requiredSeals < 0 || requiredSeals > 100} onClick={() => void submit()}>{busy ? 'Kaydediliyor…' : 'Koleksiyon serisi oluştur'}</button>
      {message ? <p role="status">{message}</p> : null}
      {error ? <p role="alert" className="error">{error}</p> : null}
    </section>
    <section className="card">
      <h2>Mağaza serileri</h2>
      {!offers.results.length ? <p className="muted">Henüz seri yok.</p> : offers.results.map(offer => <div className="collectible-offer" key={offer.id}>
        <div><strong>{offer.name}</strong><small>{offer.sold}/{offer.stock} satıldı · {offer.price} TK · {offer.requiredSeals} mühür</small></div>
        <button className="btn" type="button" disabled={busy || (offer.sold >= offer.stock && !offer.published)} onClick={() => {
          setBusy(true); setError('');
          void updateOfferPublication({ offerId: offer.id, published: !offer.published })
            .catch(cause => setError(cause instanceof Error ? cause.message : 'Durum değiştirilemedi.'))
            .finally(() => setBusy(false));
        }}>{offer.published ? 'Yayından kaldır' : 'Yayınla'}</button>
      </div>)}
      {offers.status === 'CanLoadMore' ? <button className="btn" type="button" onClick={() => offers.loadMore(40)}>Daha fazla seri göster</button> : null}
    </section>
    <style>{`.tk-collectibles-page{display:grid;gap:16px}.collectible-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}.collectible-preview{width:180px;height:120px;object-fit:contain;background:var(--surface-2);border-radius:8px}.collectible-publish{display:flex;align-items:center;gap:8px;margin:14px 0}.collectible-offer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 0;border-top:1px solid var(--line)}.collectible-offer small{display:block;margin-top:3px;color:var(--muted)}@media(max-width:600px){.collectible-offer{flex-wrap:wrap}}`}</style>
  </div>;
}
