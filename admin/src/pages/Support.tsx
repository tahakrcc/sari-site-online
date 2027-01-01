import { usePaginatedQuery } from 'convex/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useFillPage } from '../lib/useFillPage';

export function Support({ playerId }: { playerId?: Id<'players'> }) {
  const page = usePaginatedQuery(api.support.panelThreadsPaged, { playerId }, { initialNumItems: 30 });
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const term = search.trim().replace(/^@/, '').toLocaleLowerCase('tr-TR');
  const threads = page.results.filter(t =>
    (filter === 'all' || filter === t.status || (filter === 'unread' && t.unreadCount > 0)) &&
    [t.playerName, t.username, t.originalName].some(name => name?.toLocaleLowerCase('tr-TR').includes(term)));
  useFillPage(page, threads.length, 30);

  return <section className="card section-card">
    <div className="section-title"><div><h2>Destek talepleri</h2>
      <p>Mesajları okumak ve yanıtlamak için oyunda Mesajlar → Destek bölümünü aç.</p></div></div>
    <div className="filterbar">
      {!playerId && <input aria-label="Talep sahibi" placeholder="Ad veya @kullanıcı adı" value={search} onChange={e => setSearch(e.target.value)} />}
      <select aria-label="Talep durumu" value={filter} onChange={e => setFilter(e.target.value)}>
        <option value="all">Tüm talepler</option><option value="open">Açık</option>
        <option value="closed">Kapalı</option><option value="unread">Okunmamış</option>
      </select>
    </div>
    {threads.length > 0 && <div className="table-wrap"><table className="tbl">
      <thead><tr><th>Oyuncu</th><th>Durum</th><th>Okunmamış</th><th>Açılış</th><th>Son işlem</th></tr></thead>
      <tbody>{threads.map(t => <tr key={t.id}>
        <td>{t.profileAvailable ? <Link to={`/players/${t.playerId}`}>{t.playerName} · @{t.username}</Link> : t.playerName}
          {t.originalName && <small>Talep açıldığında {t.originalName}</small>}</td>
        <td><span className={`status-badge ${t.status === 'open' ? 'active' : ''}`}>{t.status === 'open' ? 'Açık' : 'Kapalı'}</span></td>
        <td>{t.unreadCount}</td><td>{new Date(t.createdAt).toLocaleString('tr-TR')}</td>
        <td>{new Date(t.updatedAt).toLocaleString('tr-TR')}</td>
      </tr>)}</tbody>
    </table></div>}
    {!threads.length && <p className="empty-state">{page.status === 'Exhausted' ? 'Talep bulunamadı.' : 'Talepler aranıyor…'}</p>}
    {page.status === 'CanLoadMore' && <button className="btn load-more" onClick={() => page.loadMore(30)}>Daha fazla talep</button>}
  </section>;
}
