import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { apiRequest, currentUser } from '../demoSession';
import './community.css';

type Player = {
  id: string; name: string; username: string; city: string; level: number;
  balance: number; suspended: boolean; revision: number;
};
type Ticket = {
  id: number; playerId: string; playerName: string; category: string; subject: string;
  message: string; replies: string[]; closed: boolean; revision: number;
};

function useRows<T>(path: string) {
  const [rows, setRows] = useState<T[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  async function load(body?: object, message = '') {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      setRows(await apiRequest<T[]>(path, body));
      setNotice(message);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'İstek tamamlanamadı.');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => { void load(); }, [path]);
  const feedback = <>
    {busy && <p role="status">Yükleniyor…</p>}
    {error && <p role="alert" className="error">{error} <button className="btn" onClick={() => load()}>Yenile</button></p>}
    {notice && <p className="community-ok" role="status">{notice}</p>}
  </>;
  return { rows, busy, load, feedback };
}

export function matches(search: string, ...fields: string[]) {
  const term = search.trim().replace(/^@/, '').toLocaleLowerCase('tr-TR');
  return fields.some(value => value.toLocaleLowerCase('tr-TR').includes(term));
}

export function Players() {
  const { playerId } = useParams();
  const [search, setSearch] = useState('');
  const { rows, busy, feedback, load } = useRows<Player>('players');
  const selected = rows.find(p => p.id === playerId);
  const visible = rows.filter(p => matches(search, p.name, p.username, p.city));
  return <section className="card section-card community">
    <div className="section-title"><div><h2>Oyuncu hesapları</h2><p>Seviye ve hesap durumunu yönet.</p></div>
      <input aria-label="Oyuncu ara" type="search" placeholder="Ad, @kullanıcı veya şehir" value={search} onChange={e => setSearch(e.target.value)} />
    </div>
    <div className="table-wrap"><table><thead><tr><th>Oyuncu</th><th>Şehir</th><th>Bakiye</th><th>Seviye</th><th>Durum</th></tr></thead>
      <tbody>{visible.map(p => <tr key={p.id} aria-selected={selected === p}>
        <td><Link to={'/players/' + p.id}>{p.name} · @{p.username}</Link></td><td>{p.city}</td>
        <td>{p.balance.toLocaleString('tr-TR')} ₺</td><td>{p.level}</td><td>{p.suspended ? 'Askıda' : 'Aktif'}</td>
      </tr>)}</tbody></table></div>
    {!busy && !visible.length && <p>Aramayla eşleşen oyuncu yok.</p>}
    {feedback}
    {!busy && playerId && !selected && <p>Oyuncu bulunamadı.</p>}
    {selected && currentUser()?.permissions?.includes("players.write") === false && <p>Salt okunur hesap</p>}
    {selected && currentUser()?.permissions?.includes("players.write") !== false && <form key={selected.id + ':' + selected.revision} onSubmit={event => {
      event.preventDefault();
      const fields = new FormData(event.currentTarget);
      void load({ id: selected.id, revision: selected.revision, level: Number(fields.get('level')),
        suspended: fields.get('state') === 'suspended' }, selected.name + ' kaydedildi.');
    }}>
      <div className="section-title"><h2>{selected.name}</h2><Link to={'/support?player=' + selected.id}>Destek talepleri</Link></div>
      <div className="filterbar">
        <label>Seviye<input name="level" required type="number" min="1" max="100" defaultValue={selected.level} /></label>
        <label>Hesap durumu<select name="state" defaultValue={selected.suspended ? 'suspended' : 'active'}>
          <option value="active">Aktif</option><option value="suspended">Askıda</option></select></label>
        <button className="btn primary" disabled={busy}>Değişiklikleri kaydet</button>
      </div>
    </form>}
  </section>;
}

export function Support() {
  const [params, setParams] = useSearchParams();
  const playerId = params.get('player');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const { rows, busy, feedback, load } = useRows<Ticket>('support');
  const visible = rows.filter(t => (!playerId || t.playerId === playerId)
    && (status === 'all' || t.closed === (status === 'closed')) && matches(search, t.subject, t.playerName));
  const selected = visible.find(t => t.id === Number(params.get('id'))) ?? visible[0];
  function change(ticket: Ticket, action: string, text?: string) {
    void load({ id: ticket.id, revision: ticket.revision, action, text },
      action === 'reply' ? 'Yanıt kaydedildi.' : action === 'close' ? 'Talep kapatıldı.' : 'Talep yeniden açıldı.');
  }
  return <section className="community">
    <div className="filterbar">
      <input type="search" aria-label="Talep ara" placeholder="Konu veya oyuncu" value={search} onChange={e => setSearch(e.target.value)} />
      <select aria-label="Talep durumu" value={status} onChange={e => setStatus(e.target.value)}>
        <option value="all">Tüm durumlar</option><option value="open">Açık</option><option value="closed">Kapalı</option>
      </select>
      {playerId && <Link to="/support">Tüm oyuncular</Link>}
    </div>
    {feedback}
    {!visible.length && !busy && <p>Eşleşen talep yok.</p>}
    <div className="ticket-grid">
      <div>{visible.map(t => <button key={t.id} className="ticket-row" aria-pressed={t === selected}
        onClick={() => setParams({ ...(playerId ? { player: playerId } : {}), id: String(t.id) })}>
        <span>#{t.id} · {t.playerName} · {t.closed ? 'Kapalı' : 'Açık'}</span><strong>{t.subject}</strong>
      </button>)}</div>
      {selected && <article key={selected.id + ':' + selected.revision} className="card section-card">
        <div className="section-title"><div><h2>{selected.subject}</h2>
          <Link to={'/players/' + selected.playerId}>{selected.playerName}</Link></div>
          <button className="btn" disabled={busy} onClick={() => change(selected, selected.closed ? 'reopen' : 'close')}>
            {selected.closed ? 'Yeniden aç' : 'Talebi kapat'}</button>
        </div>
        <p className="muted">{selected.category}</p><p>{selected.message}</p>
        {selected.replies.map((reply, i) => <blockquote key={i}>{reply}</blockquote>)}
        {!selected.closed && <form onSubmit={e => {
          e.preventDefault();
          change(selected, 'reply', String(new FormData(e.currentTarget).get('text')));
        }}>
          <label>Yönetici yanıtı<textarea name="text" required maxLength={1000} rows={4} placeholder="Yanıtını yaz…" /></label>
          <button disabled={busy} className="btn primary">Yanıtla</button>
        </form>}
      </article>}
    </div>
  </section>;
}
