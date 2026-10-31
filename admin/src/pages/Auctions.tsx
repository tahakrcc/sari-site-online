import { useState, type FormEvent } from 'react';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import type { Id } from '../../../convex/_generated/dataModel';

type DraftLot = { modelId: string; modelLabel: string; openingPrice: number; minimumIncrement: number };
const emptyLot = (): DraftLot => ({ modelId: '', modelLabel: '', openingPrice: 500000, minimumIncrement: 10000 });
const money = (value: number) => `${new Intl.NumberFormat('tr-TR').format(value)} ₺`;
const when = (value: number) => new Date(value).toLocaleString('tr-TR', { timeZone: 'Europe/Istanbul' });

function ModelPicker({ lot, index, onSelect }: { lot: DraftLot; index: number; onSelect: (model: { id: Id<'vehicleCatalog'>; brand: string; model: string; marketValue: number }) => void }) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const catalog = usePaginatedQuery(api.tkChests.adminCatalog, open ? { search: search.trim() || undefined } : 'skip', { initialNumItems: 40 });
  return <div className="auction-model-picker">
    <button type="button" className="btn auction-model-trigger" aria-expanded={open} onClick={() => setOpen(value => !value)}>{lot.modelLabel || 'Katalogdan model seç'} <span aria-hidden="true">⌄</span></button>
    {open ? <div className="auction-model-results">
      <input aria-label={`${index + 1}. araç için marka veya model ara`} placeholder="Marka veya model ara" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="auction-model-scroll">
        {catalog.results.map(model => <button type="button" key={model.id} className="auction-model-option" onClick={() => { onSelect(model); setOpen(false); }}><strong>{model.brand} {model.model}</strong><span>Piyasa {money(model.marketValue)}</span></button>)}
      </div>
      {catalog.status === 'LoadingFirstPage' ? <p className="muted">Modeller yükleniyor…</p> : null}
      {catalog.status === 'Exhausted' && !catalog.results.length ? <p className="muted">Bu aramayla eşleşen model yok.</p> : null}
      {catalog.status === 'CanLoadMore' ? <button type="button" className="btn" onClick={() => catalog.loadMore(40)}>Daha fazla model göster</button> : null}
    </div> : null}
  </div>;
}

export function Auctions() {
  const sessions = useQuery(api.auctions.adminSessionList);
  const legacy = useQuery(api.auctions.adminList);
  const createSession = useMutation(api.auctions.adminCreateSession);
  const cancelSession = useMutation(api.auctions.adminCancelSession);
  const cancelLegacy = useMutation(api.auctions.adminCancel);
  const [date, setDate] = useState('');
  const [lots, setLots] = useState<DraftLot[]>([emptyLot(), emptyLot(), emptyLot()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const updateLot = (index: number, patch: Partial<DraftLot>) => setLots(old => old.map((lot, slot) => slot === index ? { ...lot, ...patch } : lot));
  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true); setError(''); setMessage('');
    try { await action(); setMessage(success); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    const startsAt = Date.parse(`${date}T20:00:00+03:00`);
    if (!Number.isFinite(startsAt)) { setError('Geçerli bir tarih seç.'); return; }
    void run(() => createSession({ startsAt, lots: lots.map(lot => ({ modelId: lot.modelId as Id<'vehicleCatalog'>, openingPrice: lot.openingPrice, minimumIncrement: lot.minimumIncrement })) }), 'Üç araçlık oturum planlandı. Araçlar 19.45’te duyurulacak.');
  }
  return <>
    <p className="muted">Her gün 20.00’de tek oturum. Üç model 19.45’te açıklanır; teklifler sırayla alınır.</p>
    {error && <div className="error card" role="alert">{error}</div>}
    {message && <div className="ok card" role="status">{message}</div>}
    <form className="card form" onSubmit={submit}>
      <h2>Üç araçlık oturum planla</h2>
      <label>Oturum günü · Türkiye saati<input type="date" required value={date} onChange={event => setDate(event.target.value)} /></label>
      <p className="hint">19.45: açıklama · 20.00: ilk tur · her araç 8 dakika · turlar arasında 1 dakika. Son saniye teklifleri süreyi en fazla 2 dakika uzatır.</p>
      {lots.map((lot, index) => <div key={index} className="card form auction-lot-card">
        <h3>{index + 1}. araç</h3>
        <span className="auction-field-label">Model</span><ModelPicker lot={lot} index={index} onSelect={model => updateLot(index, { modelId: model.id, modelLabel: `${model.brand} ${model.model} · piyasa ${money(model.marketValue)}`, openingPrice: Math.round(model.marketValue * .75 / 1000) * 1000 })} />
        <div className="row2">
          <label>Açılış fiyatı (₺)<input type="number" required min={1} value={lot.openingPrice} onChange={event => updateLot(index, { openingPrice: Number(event.target.value) })} /></label>
          <label>Minimum teklif artışı (₺)<input type="number" required min={1} value={lot.minimumIncrement} onChange={event => updateLot(index, { minimumIncrement: Number(event.target.value) })} /></label>
        </div>
      </div>)}
      <button className="btn primary" disabled={busy || !date || lots.some(lot => !lot.modelId)}>Oturumu Planla</button>
    </form>
    <section className="card form"><h2>Planlı ve canlı oturumlar</h2>{sessions?.length ? sessions.map((session: any) => <div key={session._id} className="auction-session-row">
      <strong>{when(session.startsAt)} · {session.status}</strong><br />
      <small>19.45 açıklama · {session.lots.filter(Boolean).map((lot: any) => lot.vehicleTitle).join(' → ')}</small><br />
      <button type="button" className="btn" disabled={busy} onClick={() => {
        if (window.confirm('Oturumu iptal edip aktif teklif blokelerini iade etmek istiyor musun?')) void run(() => cancelSession({ sessionId: session._id }), 'Oturum iptal edildi.');
      }}>Oturumu iptal et</button>
    </div>) : <p className="muted">Planlı oturum yok.</p>}</section>
    {!!legacy?.some((row: any) => !row.sessionId && ['scheduled', 'live'].includes(row.status)) && <section className="card form"><h2>Eski tek araçlık açık artırmalar</h2>{legacy.filter((row: any) => !row.sessionId && ['scheduled', 'live'].includes(row.status)).map((row: any) => <div key={row.id} className="auction-session-row">
      <strong>{row.vehicleTitle}</strong> · {row.status} · {money(row.currentPrice)}<br />
      <button type="button" className="btn" disabled={busy} onClick={() => { if (window.confirm('Bu açık artırmayı iptal etmek istiyor musun?')) void run(() => cancelLegacy({ auctionId: row.id }), 'Açık artırma iptal edildi.'); }}>İptal et</button>
    </div>)}</section>}
    <style>{`
      .auction-lot-card{margin:12px 0;padding:18px;background:var(--surface-2);border-color:var(--line)}
      .auction-lot-card h3{margin:0 0 14px;color:var(--ink)}
      .auction-lot-card .row2{margin-top:14px}
      .auction-field-label{display:block;margin-bottom:7px;color:#b4b8c1;font-size:9px;font-weight:750;letter-spacing:.05em;text-transform:uppercase}
      .auction-model-trigger{width:100%;min-height:44px;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;overflow:hidden}
      .auction-model-trigger span{flex:none}
      .auction-model-results{margin-top:8px;padding:12px;border:1px solid var(--line);border-radius:9px;background:var(--surface-3)}
      .auction-model-results input{width:100%;background:#101115;color:var(--ink)}
      .auction-model-scroll{max-height:240px;overflow-y:auto;margin:8px 0}
      .auction-model-option{display:flex;width:100%;gap:12px;align-items:center;justify-content:space-between;padding:10px;border:0;border-bottom:1px solid var(--line);background:transparent;color:var(--ink);text-align:left;cursor:pointer}
      .auction-model-option:hover,.auction-model-option:focus-visible{background:rgba(255,210,28,.09)}
      .auction-model-option span{color:var(--muted);font-size:11px;white-space:nowrap}
      .auction-session-row{padding:12px 0;border-bottom:1px solid var(--line)}
      .auction-session-row:last-child{border-bottom:0}
      .auction-session-row .btn{margin-top:9px}
      @media(max-width:600px){.auction-lot-card .row2{grid-template-columns:1fr}.auction-model-option{align-items:flex-start;flex-direction:column;gap:3px}}
    `}</style>
  </>;
}
