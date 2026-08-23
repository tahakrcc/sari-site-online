import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useState } from 'react';

import { api } from '../../../convex/_generated/api';

const count = (value?: { count: number; truncated: boolean }) => value ? `${value.count}${value.truncated ? '+' : ''}` : '…';

export function Health() {
  const health = useQuery(api.operationalEvents.health, {});
  const incidents = usePaginatedQuery(api.operationalEvents.list, { status: 'open' }, { initialNumItems: 20 });
  const setStatus = useMutation(api.operationalEvents.setStatus);
  const [note, setNote] = useState('İncelendi');

  return (
    <div className="stack">
      <section className="card">
        <h2>Operasyon sağlığı</h2>
        <p className="muted">Sayıların sonundaki + işareti, güvenli sorgu sınırının aşıldığını gösterir.</p>
        <div className="stats-grid">
          <div><strong>{count(health?.incidents.open)}</strong><span>Açık olay</span></div>
          <div><strong>{count(health?.storeFinalization.failed)}</strong><span>IAP finalization hata</span></div>
          <div><strong>{count(health?.push.failures)}</strong><span>Push hata</span></div>
          <div><strong>{count(health?.accountDeletion.running)}</strong><span>Silme işi çalışıyor</span></div>
          <div><strong>{count(health?.uploadCleanupQueue)}</strong><span>Upload cleanup kuyruğu</span></div>
          <div><strong>{health?.replenishment?.errors ?? 0}</strong><span>İkmal son hata</span></div>
        </div>
        {health?.replenishment?.lastError ? <div className="error">{health.replenishment.lastError}</div> : null}
      </section>
      <section className="card">
        <h2>Açık istemci olayları</h2>
        <label>İnceleme notu<input value={note} onChange={(event) => setNote(event.target.value)} maxLength={240} /></label>
        <div className="table-wrap"><table><thead><tr><th>Son görülme</th><th>Kaynak</th><th>Mesaj</th><th>Tekrar</th><th>İşlem</th></tr></thead><tbody>
          {incidents.results.map((event) => <tr key={event._id}>
            <td>{new Date(event.lastSeenAt).toLocaleString('tr-TR')}</td><td>{event.source}</td><td><strong>{event.context}</strong><br />{event.message}</td><td>{event.occurrences}</td>
            <td><button className="btn sm" onClick={() => void setStatus({ eventId: event._id, status: 'acknowledged', note })}>Onayla</button> <button className="btn sm" onClick={() => void setStatus({ eventId: event._id, status: 'resolved', note })}>Çöz</button></td>
          </tr>)}
        </tbody></table></div>
        {incidents.status === 'CanLoadMore' ? <button className="btn" onClick={() => incidents.loadMore(20)}>Daha fazla</button> : null}
      </section>
    </div>
  );
}
