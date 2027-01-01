import { Link } from 'react-router-dom';
import type { Id } from '../../convex/_generated/dataModel';
import { useFillPage } from '../lib/useFillPage';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useState } from 'react';

import { api } from '../../convex/_generated/api';
import { useMinuteRefreshKey } from '../lib/useMinuteRefreshKey';

const count = (value?: { count: number; truncated: boolean }) => value ? `${value.count}${value.truncated ? '+' : ''}` : '…';

export function Health() {
  const refreshKey = useMinuteRefreshKey();
  const health = useQuery(api.operationalEvents.health, { refreshKey });
  const [status, setFilter] = useState<'open' | 'acknowledged' | 'resolved'>('open');
  const [version, setVersion] = useState('');
  const [day, setDay] = useState('');
  const incidents = usePaginatedQuery(api.operationalEvents.list, { status }, { initialNumItems: 20 });
  const rows = incidents.results.filter(event =>
    (!version.trim() || event.appVersion?.includes(version.trim()))
    && (!day || new Date(event.lastSeenAt).toLocaleDateString('sv-SE') === day));
  useFillPage(incidents, rows.length, 20);
  const setStatus = useMutation(api.operationalEvents.setStatus);
  const resolveStale = useMutation(api.operationalEvents.resolveStale);
  const removeFailedPushRegistrations = useMutation(api.operationalEvents.removeFailedPushRegistrations);
  const [note, setNote] = useState('İncelendi');
  const [message, setMessage] = useState('');

  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const change = async (eventId: Id<'operationalEvents'>, next: 'acknowledged' | 'resolved') => {
    if (busy) return;
    setBusy(true);
    setResult('');
    try {
      await setStatus({ eventId, status: next, note });
      setResult(next === 'resolved' ? 'Olay çözüldü.' : 'Olay onaylandı.');
    } catch (error) {
      setResult(error instanceof Error ? error.message : 'Durum güncellenemedi.');
    } finally { setBusy(false); }
  };

  return (
    <div className="stack">
      <section className="card">
        <h2>Operasyon sağlığı</h2>
        <p className="muted">Sayıların sonundaki + işareti, güvenli sorgu sınırının aşıldığını gösterir.</p>
        <div className="stats-grid">
          <div><strong>{count(health?.incidents.open)}</strong><span>Açık olay</span></div>
          <div><strong>{count(health?.storeFinalization.failed)}</strong><span>IAP finalization hata</span></div>
          <div><strong>{count(health?.push.failures)}</strong><span>Son 24 saatte push hata</span></div>
          <div><strong>{count(health?.accountDeletion.running)}</strong><span>Silme işi çalışıyor</span></div>
          <div><strong>{count(health?.uploadCleanupQueue)}</strong><span>Upload cleanup kuyruğu</span></div>
          <div><strong>{health?.replenishment?.errors ?? 0}</strong><span>İkmal son hata</span></div>
        </div>
        {health?.replenishment?.lastError ? <div className="error">{health.replenishment.lastError}</div> : null}
        {health ? <p className="muted">Geçmiş push hatası: {count(health.push.historicalFailures)} · Son 24 saatte DeveloperError: {health.push.developerErrors} · Geçersiz cihaz: {health.push.deviceNotRegistered}</p> : null}
        <div className="actions">
          <button className="btn" onClick={() => void resolveStale({ note: note.trim() || '7 günden uzun süredir tekrarlanmadı' }).then((result) => setMessage(`${result.resolved} eski olay çözüldü${result.hasMore ? '; yeniden çalıştırabilirsin' : ''}.`)).catch((error) => setMessage(error instanceof Error ? error.message : 'İşlem başarısız'))}>7 günden eski olayları çöz</button>
          <button className="btn danger" onClick={() => { if (window.confirm('Yalnızca sürekli hata veren ve hiç başarılı olmamış eski cihaz bildirim kayıtları temizlensin mi?')) void removeFailedPushRegistrations({}).then((result) => setMessage(`${result.removed} bozuk cihaz kaydı temizlendi.`)).catch((error) => setMessage(error instanceof Error ? error.message : 'İşlem başarısız')); }}>Bozuk push kayıtlarını temizle</button>
        </div>
        {message ? <p className="muted">{message}</p> : null}
      </section>
      <section className="card">
        <h2>İstemci olayları</h2>
        <div className="filterbar review-filters">
          <select aria-label="Olay durumu" value={status} onChange={e => { setFilter(e.target.value as typeof status); setResult(''); }}>
            <option value="open">Açık</option><option value="acknowledged">Onaylandı</option><option value="resolved">Çözüldü</option>
          </select>
          <label>Son görülme<input type="date" value={day} onChange={e => setDay(e.target.value)} /></label>
          <input aria-label="Uygulama sürümü" placeholder="Sürüm" value={version} onChange={e => setVersion(e.target.value)} />
        </div>
        {status !== 'resolved' && <label>İnceleme notu<input value={note} onChange={event => setNote(event.target.value)} maxLength={240} /></label>}
        {result && <p role="status">{result}</p>}
        {!rows.length && <p className="empty-state">{incidents.status === 'Exhausted' ? 'Olay bulunamadı.' : 'Olaylar aranıyor…'}</p>}
        {!!rows.length && <div className="table-wrap"><table className="tbl">
          <thead><tr><th>Son görülme</th><th>Kaynak</th><th>Olay</th><th>Tekrar</th><th>İnceleme</th></tr></thead>
          <tbody>{rows.map(event => <tr key={event._id}>
            <td>{new Date(event.lastSeenAt).toLocaleString('tr-TR')}<small>{event.platform} · {event.appVersion || 'Sürüm yok'}</small></td>
            <td>{event.source}<small>{event.severity}</small></td>
            <td style={{ whiteSpace: 'normal', overflowWrap: 'anywhere' }}>
              <strong>{event.context} · {event.errorName}</strong>{event.message}
              <details><summary>Teknik ayrıntılar</summary>
                <p>İlk görülme · {new Date(event.firstSeenAt).toLocaleString('tr-TR')}</p>
                <Link to={`/players/${event.playerId}`}>İlk bildiren oyuncu</Link>
                <pre style={{ whiteSpace: 'pre-wrap', maxWidth: '55ch' }}>{event.stack || 'Hata izi yok'}</pre>
                {event.breadcrumbs?.map((item, i) => <p key={i}>{item}</p>)}
              </details>
            </td>
            <td>{event.occurrences}</td>
            <td>{event.resolutionNote && <p>{event.resolutionNote}</p>}
              {event.acknowledgedAt && <small>{new Date(event.acknowledgedAt).toLocaleString('tr-TR')}</small>}
              {status === 'open' && <button disabled={busy} className="btn sm" onClick={() => change(event._id, 'acknowledged')}>Onayla</button>}
              {status !== 'resolved' && <button disabled={busy} className="btn sm" onClick={() => change(event._id, 'resolved')}>Çöz</button>}
            </td>
          </tr>)}</tbody>
        </table></div>}
        {incidents.status === 'CanLoadMore' ? <button className="btn" onClick={() => incidents.loadMore(20)}>Daha fazla</button> : null}
      </section>
    </div>
  );
}
