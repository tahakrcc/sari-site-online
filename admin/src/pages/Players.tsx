import { useState } from 'react';
import { useQuery, useMutation } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

export function Players() {
  const [search, setSearch] = useState('');
  const list = useQuery(api.adminPanel.players, { search: search.trim() || undefined });
  const grantCash = useMutation(api.adminPanel.grantCash);
  const grantXp = useMutation(api.adminPanel.grantXp);
  const setLevel = useMutation(api.adminPanel.setLevel);
  const setRole = useMutation(api.adminPanel.setRole);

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
                  <td>{p.displayName} <span className="muted">@{p.username}</span></td>
                  <td>{p.city}</td>
                  <td>{p.role === 'admin' ? <span className="soon">admin</span> : 'oyuncu'}</td>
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
              {sel.role === 'admin' ? (
                <button className="btn danger" onClick={() => { if (window.confirm(`${sel.displayName} hesabının admin yetkisi alınsın mı?`)) run(() => setRole({ playerId: sel.id, role: 'player', note: note || undefined }), 'Admin yetkisi alındı ✓'); }}>Admin’i al</button>
              ) : null}
            </div>
            {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
          </div>
        )}
      </>
  );
}
