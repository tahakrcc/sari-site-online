import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

export function Audit() {
  const log = useQuery(api.adminPanel.auditLog);
  return (
    <>
        {log === undefined ? <p className="muted">Yükleniyor…</p> : log === null ? <p className="error">Yetki yok.</p> : log.length === 0 ? <p className="muted">Kayıt yok.</p> : (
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
      </>
  );
}
