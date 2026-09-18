import { usePaginatedQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

export function Audit() {
  const logPage = usePaginatedQuery(api.adminPanel.auditLogPaged, {}, { initialNumItems: 50 });
  const loginPage = usePaginatedQuery(api.adminAccess.loginEventsPaged, {}, { initialNumItems: 50 });
  const log = logPage.results;
  const loginEvents = loginPage.results;
  return (
    <>
        <h2>Yönetici girişleri</h2>
        {loginPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : loginEvents.length === 0 ? <p className="muted">Giriş kaydı yok.</p> : (
          <table className="tbl">
            <thead><tr><th>Tarih</th><th>Yönetici</th><th>IP</th><th>Yaklaşık konum</th><th>Cihaz</th></tr></thead>
            <tbody>{loginEvents.map((event) => <tr key={event.id}>
              <td className="muted">{new Date(event.createdAt).toLocaleString('tr-TR')}</td>
              <td>{event.adminName}</td><td>{event.ip}</td>
              <td>{[event.city, event.region, event.country].filter(Boolean).join(', ') || 'Bilinmiyor'}</td>
              <td className="muted">{event.userAgent ?? 'Bilinmiyor'}</td>
            </tr>)}</tbody>
          </table>
        )}
        {loginPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => loginPage.loadMore(50)}>Daha fazla giriş yükle</button> : null}
        <h2>Yönetim işlemleri</h2>
        {logPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : log.length === 0 ? <p className="muted">Kayıt yok.</p> : (
          <table className="tbl">
            <thead><tr><th>Tarih</th><th>İşlem</th><th>Admin</th><th>Hedef</th><th>Tutar</th><th>Not</th></tr></thead>
            <tbody>
              {log.map((a) => (
                <tr key={a.id}>
                  <td className="muted">{new Date(a.createdAt).toLocaleString('tr-TR')}</td>
                  <td><span className="soon">{a.action}</span></td>
                  <td>{a.adminName}</td>
                  <td>{a.targetName ?? '—'}</td>
                  <td>{a.amount != null ? new Intl.NumberFormat('tr-TR').format(a.amount) : '—'}</td>
                  <td className="muted">{a.detail ?? a.note ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {logPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => logPage.loadMore(50)}>Daha fazla işlem yükle</button> : null}
      </>
  );
}
