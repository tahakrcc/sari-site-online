import { useState } from 'react';
import { usePaginatedQuery } from 'convex/react';
import { Link } from 'react-router-dom';
import { api } from '../../convex/_generated/api';
import { useFillPage } from '../lib/useFillPage';

const categories = { bug: 'Hata', gameplay: 'Oynanış', market: 'Pazar', design: 'Tasarım' };

export function Feedback() {
  const [category, setCategory] = useState<keyof typeof categories | ''>('');
  const [version, setVersion] = useState('');
  const [day, setDay] = useState('');
  const [commentsOnly, setCommentsOnly] = useState(false);
  const page = usePaginatedQuery(api.appFeedback.panelPaged, { category: category || undefined }, { initialNumItems: 30 });
  const rows = page.results.filter(row => (!version.trim() || row.version?.includes(version.trim()))
    && (!day || new Date(row.createdAt).toLocaleDateString('sv-SE') === day) && (!commentsOnly || row.comment));
  useFillPage(page, rows.length, 30);

  return <section className="card section-card">
    <div className="section-title"><div><h2>Geri bildirimler</h2><p>Oyuncuların uygulama değerlendirmeleri</p></div></div>
    <div className="filterbar review-filters">
      <select aria-label="Kategori" value={category} onChange={e => setCategory(e.target.value as typeof category)}>
        <option value="">Tüm kategoriler</option>
        {Object.entries(categories).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </select>
      <input aria-label="Tarih" type="date" value={day} onChange={e => setDay(e.target.value)} />
      <input aria-label="Sürüm" placeholder="Sürüm" value={version} onChange={e => setVersion(e.target.value)} />
      <label><input type="checkbox" checked={commentsOnly} onChange={e => setCommentsOnly(e.target.checked)} /> Yalnızca yorumlar</label>
    </div>
    {!rows.length && <p className="empty-state">{page.status === 'Exhausted' ? 'Geri bildirim bulunamadı.' : 'Kayıtlar aranıyor…'}</p>}
    {!!rows.length && <div className="table-wrap"><table className="tbl">
      <thead><tr><th>Tarih ve sürüm</th><th>Oyuncu</th><th>Kategori</th><th>Puan</th><th>Yorum</th></tr></thead>
      <tbody>{rows.map(row => <tr key={row.id}>
        <td>{new Date(row.createdAt).toLocaleString('tr-TR')}<small>{row.version || 'Sürüm yok'}</small></td>
        <td>{row.playerId ? <Link to={`/players/${row.playerId}`}>{row.name}</Link> : row.name}</td>
        <td>{categories[row.category]}</td><td>{row.rating} / 5</td>
        <td style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{row.comment || '—'}</td>
      </tr>)}</tbody>
    </table></div>}
    {page.status === 'CanLoadMore' && <button className="btn load-more" onClick={() => page.loadMore(30)}>Daha fazla geri bildirim</button>}
  </section>;
}
