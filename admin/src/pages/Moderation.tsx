import { useState } from 'react';
import { useMemo } from 'react';
import { usePaginatedQuery, useMutation } from 'convex/react';

import { api } from '../../../convex/_generated/api';

type Resolution = { action: 'no_action' | 'warning' | 'removed'; note: string };
const ACTIONS: { id: Resolution['action']; label: string }[] = [
  { id: 'no_action', label: 'İşlem yapılmadı' },
  { id: 'warning', label: 'Uyarı verildi' },
  { id: 'removed', label: 'İçerik kaldırıldı' },
];

export function Moderation() {
  const listingPage = usePaginatedQuery(api.reports.openListingReportsPaged, {}, { initialNumItems: 30 });
  const contentPage = usePaginatedQuery(api.reports.openContentReportsPaged, {}, { initialNumItems: 30 });
  const reports = useMemo(() => [...listingPage.results, ...contentPage.results].sort((a, b) => b.createdAt - a.createdAt), [listingPage.results, contentPage.results]);
  const markListingReviewed = useMutation(api.reports.markListingReviewed);
  const markContentReviewed = useMutation(api.reports.markContentReviewed);
  const forceRemove = useMutation(api.admin.forceRemoveListing);
  const [msg, setMsg] = useState('');
  const [draft, setDraft] = useState<Record<string, Resolution>>({});

  const get = (id: string): Resolution => draft[id] ?? { action: 'no_action', note: '' };
  const set = (id: string, patch: Partial<Resolution>) =>
    setDraft((prev) => ({ ...prev, [id]: { ...get(id), ...patch } }));

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setMsg('');
    try { await fn(); setMsg(ok); } catch (e) { setMsg(e instanceof Error ? e.message : 'Hata'); }
  };

  return (
    <>
      {listingPage.status === 'LoadingFirstPage' || contentPage.status === 'LoadingFirstPage' ? <p className="muted">Yükleniyor…</p> : reports.length === 0 ? <p className="muted">Açık şikâyet yok.</p> : (
        <div className="list-col">
          {reports.map((r) => {
            const res = get(r.id);
            const isActiveListing = r.kind === 'listing' && 'listingGameId' in r && (r as { listingActive?: boolean }).listingActive;
            return (
              <div key={r.id} className="card report">
                <div className="dmg-head">
                  <div><strong>{r.title}</strong> <span className="soon">{r.kind}</span></div>
                  <span className="muted">{new Date(r.createdAt).toLocaleString('tr-TR')}</span>
                </div>
                <p className="muted">Sebep: {r.reason}{r.note ? ` — ${r.note}` : ''}</p>

                <div className="field">
                  <label>Sonuç (şikâyetçiye bildirilir)</label>
                  <select value={res.action} onChange={(e) => set(r.id, { action: e.target.value as Resolution['action'] })}>
                    {ACTIONS.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label>Açıklama (opsiyonel) — giderilen durum / neden işlem yapılmadığı</label>
                  <textarea
                    value={res.note}
                    maxLength={400}
                    placeholder="Örn: İlan yanıltıcı bulunduğu için kaldırıldı."
                    onChange={(e) => set(r.id, { note: e.target.value })}
                  />
                </div>

                <div className="actions">
                  {isActiveListing ? (
                    <button className="btn danger" onClick={() => { if (window.confirm('Bu ilan kalıcı olarak kaldırılsın mı?')) act(() => forceRemove({ gameId: (r as { listingGameId: string }).listingGameId }), 'İlan kaldırıldı ✓'); }}>İlanı Kaldır</button>
                  ) : null}
                  <button className="btn primary" onClick={() => act(() => r.kind === 'listing'
                    ? markListingReviewed({ reportId: r.id, action: res.action, note: res.note.trim() || undefined })
                    : markContentReviewed({ reportId: r.id, action: res.action, note: res.note.trim() || undefined }), 'Sonuçlandırıldı, şikâyetçi bilgilendirildi ✓')}>Sonuçlandır & Bildir</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {listingPage.status === 'CanLoadMore' || contentPage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => { if (listingPage.status === 'CanLoadMore') listingPage.loadMore(30); if (contentPage.status === 'CanLoadMore') contentPage.loadMore(30); }}>Daha fazla şikâyet yükle</button> : null}
      {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
    </>
  );
}
