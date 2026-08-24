import { useState } from 'react';
import { useAction, usePaginatedQuery, useQuery, useMutation } from 'convex/react';
import { Link, useParams } from 'react-router-dom';
import type { Id } from '../../../convex/_generated/dataModel';

import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

export function Players() {
  const { playerId } = useParams();
  const [search, setSearch] = useState('');
  const list = useQuery(api.adminPanel.players, { search: search.trim() || undefined });
  const me = useQuery(api.players.me);
  const grantCash = useMutation(api.adminPanel.grantCash);
  const grantXp = useMutation(api.adminPanel.grantXp);
  const setLevel = useMutation(api.adminPanel.setLevel);
  const setRole = useAction(api.adminMfa.setRole);
  const detail = useQuery(api.adminPanel.playerDetail, playerId ? { playerId: playerId as Id<'players'> } : 'skip');
  const garage = usePaginatedQuery(api.adminOperations.playerGaragePaged, playerId ? { playerId: playerId as Id<'players'> } : 'skip', { initialNumItems: 30 });
  const purchases = usePaginatedQuery(api.adminOperations.transactionsPaged, playerId ? { buyerId: playerId as Id<'players'> } : 'skip', { initialNumItems: 20 });
  const sales = usePaginatedQuery(api.adminOperations.transactionsPaged, playerId ? { sellerId: playerId as Id<'players'> } : 'skip', { initialNumItems: 20 });
  const catalog = useQuery(api.adminOperations.catalogOptions, {});
  const addVehicle = useMutation(api.adminOperations.addVehicleToGarage);
  const archiveVehicle = useMutation(api.adminOperations.archiveGarageVehicle);

  type Row = NonNullable<typeof list>[number];
  const [sel, setSel] = useState<Row | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState('');

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await fn(); setMsg(ok); setAmount(''); }
    catch (e) { setMsg(e instanceof Error ? e.message : 'Hata'); }
  };

  return (
    <>
        <input className="search-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Ad, kullanıcı adı, şehir ara…" />
        {list === undefined ? <p className="muted">Yükleniyor…</p> : list === null ? <p className="error">Yetki yok.</p> : (
          <table className="tbl">
            <thead><tr><th>Oyuncu</th><th>Şehir</th><th>Rol</th><th>Bakiye</th><th>Seviye</th><th></th></tr></thead>
            <tbody>
              {list.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/players/${p.id}`}>{p.displayName}</Link> <span className="muted">@{p.username}</span></td>
                  <td>{p.city}</td>
                  <td>{p.role !== 'player' ? <span className="soon">{p.role}</span> : 'oyuncu'}</td>
                  <td>{fmt(p.balance)} ₺</td>
                  <td>{p.level}</td>
                  <td><button className="btn" onClick={() => { setSel(p); setMsg(''); }}>Yönet</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {sel && (
          <div className="card manage">
            <div className="dmg-head"><h2>{sel.displayName} · @{sel.username}</h2><button className="btn" onClick={() => setSel(null)}>Kapat</button></div>
            <p className="muted">Bakiye {fmt(sel.balance)} ₺ · Seviye {sel.level} · {sel.saleCount} satış / {sel.purchaseCount} alış {sel.galleryName ? `· Galeri: ${sel.galleryName}` : ''}</p>
            <div className="row2">
              <input value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Tutar / seviye" type="number" />
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Not (opsiyonel)" />
            </div>
            <div className="actions">
              <button className="btn" onClick={() => run(() => grantCash({ playerId: sel.id, amount: Number(amount), note: note || undefined }), 'Bakiye eklendi ✓')}>+ Bakiye</button>
              <button className="btn" onClick={() => run(() => grantXp({ playerId: sel.id, amount: Number(amount), note: note || undefined }), 'XP eklendi ✓')}>+ XP</button>
              <button className="btn" onClick={() => run(() => setLevel({ playerId: sel.id, level: Number(amount), note: note || undefined }), 'Seviye ayarlandı ✓')}>Seviye = Tutar</button>
              {me?.role === 'owner' && sel.role !== 'owner' ? (
                <button className={sel.role === 'admin' ? 'btn danger' : 'btn'} disabled={note.trim().length < 3} onClick={() => {
                  const role = sel.role === 'admin' ? 'player' : 'admin';
                  if (window.confirm(`${sel.displayName} hesabı ${role} yapılsın mı? Tüm oturumları kapatılır.`)) {
                    run(() => setRole({ playerId: sel.id, role, reason: note.trim() }), 'Rol değiştirildi ✓');
                  }
                }}>{sel.role === 'admin' ? 'Admin’i al' : 'Admin yap'}</button>
              ) : null}
            </div>
            {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
          </div>
        )}
        {detail ? <div className="card manage">
          <h2>{detail.account.displayName} · {detail.account.status}</h2>
          <p className="muted">Rol {detail.account.role} · {detail.stats.purchaseCount} alış / {detail.stats.saleCount} satış · {detail.gallery?.name ?? 'Galeri yok'}</p>
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Araç işlemi nedeni (zorunlu)" />
          <div className="actions">
            <button className="btn" disabled={!catalog?.[0] || note.trim().length < 3} onClick={() => catalog?.[0] && run(() => addVehicle({
              playerId: detail.account.id, catalogId: catalog[0].id, year: catalog[0].years[0] ?? new Date().getFullYear(), mileage: 0,
              trim: 'Standart', color: 'black', colorName: 'Siyah', reason: note.trim(), idempotencyKey: crypto.randomUUID(),
            }), 'Yeni araç üretildi ✓')}>Katalogdan araç ekle</button>
          </div>
          <h3>Garaj</h3>
          <table className="tbl"><tbody>{garage.results.map((vehicle) => <tr key={vehicle.id}><td>{vehicle.brand} {vehicle.model} {vehicle.trim}</td><td>{vehicle.year}</td><td>{vehicle.id}</td><td><button className="btn danger" disabled={note.trim().length < 3} onClick={() => run(() => archiveVehicle({ playerId: detail.account.id, vehicleGameId: vehicle.id, reason: note.trim(), idempotencyKey: crypto.randomUUID() }), 'Araç arşivlendi ✓')}>Arşivle</button></td></tr>)}</tbody></table>
          {garage.status === 'CanLoadMore' ? <button className="btn" onClick={() => garage.loadMore(30)}>Daha fazla araç</button> : null}
          <h3>Alış / satış geçmişi</h3>
          <table className="tbl"><tbody>{[...purchases.results, ...sales.results].sort((a, b) => b.completedAt - a.completedAt).map((tx) => <tr key={`${tx.id}-${tx.buyer.id === detail.account.id ? 'b' : 's'}`}><td>{new Date(tx.completedAt).toLocaleString('tr-TR')}</td><td>{tx.seller.name} → {tx.buyer.name}</td><td>{tx.vehicleGameId}</td><td>{fmt(tx.price)} ₺</td></tr>)}</tbody></table>
          {purchases.status === 'CanLoadMore' ? <button className="btn" onClick={() => purchases.loadMore(20)}>Daha fazla alış</button> : null}
          {sales.status === 'CanLoadMore' ? <button className="btn" onClick={() => sales.loadMore(20)}>Daha fazla satış</button> : null}
        </div> : null}
      </>
  );
}
