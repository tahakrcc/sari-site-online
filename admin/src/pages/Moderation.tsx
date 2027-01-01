import { useState } from 'react';
import { useMutation, usePaginatedQuery } from 'convex/react';
import { Link } from 'react-router-dom';
import type { FunctionReturnType } from 'convex/server';
import { api } from '../../convex/_generated/api';
import type { Id } from '../../convex/_generated/dataModel';
import { useFillPage } from '../lib/useFillPage';

type Report = FunctionReturnType<typeof api.reports.moderationPaged>['page'][number];
type Action = NonNullable<Report['resolutionAction']>;
const labels = { listing: 'İlan', gallery: 'Galeri', profile: 'Profil' };
const decisions = { no_action: 'İşlem yapılmadı', warning: 'Uyarı verildi', removed: 'İçerik kaldırıldı' };
const date = (time: number) => new Date(time).toLocaleString('tr-TR');

function Account({ player }: { player: Report['reporter'] }) {
  return player ? <Link to={`/players/${player.id}`}>{player.name} · @{player.username}</Link> : <>Hesap bulunamadı</>;
}

export function Moderation({ playerId }: { playerId?: Id<'players'> }) {
  const [status, setStatus] = useState<'open' | 'reviewed'>('open');
  const [message, setMessage] = useState('');
  const args = { playerId, status };
  const listings = usePaginatedQuery(api.reports.moderationPaged, { ...args, source: 'reports' }, { initialNumItems: 30 });
  const content = usePaginatedQuery(api.reports.moderationPaged, { ...args, source: 'contentReports' }, { initialNumItems: 30 });
  useFillPage(listings, listings.results.length, 30);
  useFillPage(content, content.results.length, 30);
  const reports = [...listings.results, ...content.results].sort((a, b) => b.createdAt - a.createdAt);
  const pages = [listings, content];
  const loading = pages.some(p => p.status !== 'Exhausted');
  return <div className="stack">
    <section className="card section-card">
      <div className="section-title"><div><h2>Şikâyetler</h2>
        <p>{playerId ? 'Bu oyuncunun bildirdiği veya hesabıyla ilişkili kayıtlar' : 'İlan, galeri ve profil bildirimleri'}</p></div>
        <select aria-label="Şikâyet durumu" value={status} onChange={e => { setStatus(e.target.value as typeof status); setMessage(''); }}>
          <option value="open">Açık şikâyetler</option><option value="reviewed">İncelenenler · Arşiv</option>
        </select>
      </div>
      {message && <p role="status" className="ok">{message}</p>}
      {!reports.length && <p className="empty-state">{loading ? 'Şikâyetler aranıyor…' : 'Bu görünümde şikâyet yok.'}</p>}
    </section>
    {reports.map(report => <article key={report.id} className="card section-card review-record">
      <div className="section-title">
        <div><span className="eyebrow">{labels[report.kind]} · {date(report.createdAt)}</span><h2>{report.title}</h2></div>
        <span className="count-pill">{report.status === 'open' ? 'Açık' : 'İncelendi'}</span>
      </div>
      <p>Şikâyetçi · <Account player={report.reporter} /></p>
      <p>Hedef · {report.system ? 'Sistem ilanı' : <Account player={report.target} />}</p>
      <p><strong>{report.reason}</strong></p>
      <p style={{ whiteSpace: 'pre-wrap' }}>{report.note || 'Ek açıklama yok.'}</p>
      <details>
        <summary>İçerik ve kayıt ayrıntıları</summary>
        <p>Şikâyet anı · {report.evidence || 'Kayıt yok'}</p>
        <p>Güncel içerik · {report.current || 'Erişilemiyor'}</p>
        <p>Oyun içi yol · <code>{report.route}</code></p>
        <p>Kayıt · {report.id}</p>
      </details>
      {report.status === 'reviewed' ? <>
        <p><strong>{report.resolutionAction ? decisions[report.resolutionAction] : 'Karar kaydı yok'}</strong>
          {' · '}{report.resolvedByName || 'Yetkili belirtilmemiş'}{report.resolvedAt && ` · ${date(report.resolvedAt)}`}</p>
        {report.resolutionNote && <p>{report.resolutionNote}</p>}
      </> : <Decision report={report} onDone={setMessage} />}
    </article>)}
    {pages.some(p => p.status === 'CanLoadMore') && <button className="btn load-more" onClick={() => {
      for (const page of pages) if (page.status === 'CanLoadMore') page.loadMore(30);
    }}>Daha fazla şikâyet</button>}
  </div>;
}

function Decision({ report, onDone }: { report: Report; onDone: (message: string) => void }) {
  const listing = useMutation(api.reports.markListingReviewed);
  const content = useMutation(api.reports.markContentReviewed);
  const [action, setAction] = useState<Action>('no_action');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const invalid = (action === 'removed' && !report.listingActive) || (action === 'warning' && !report.target);
  const submit = async () => {
    const description = action === 'removed' ? 'İlan kapanacak ve aktif teklifler reddedilecek.'
      : action === 'warning' ? `@${report.target?.username} hesabına uyarı gönderilecek.` : 'Yaptırım uygulanmayacak.';
    if (busy || invalid || !window.confirm(`${report.title}\n${description}\nKarar şikâyetçiye bildirilsin mi?`)) return;
    setBusy(true);
    setError('');
    onDone('');
    try {
      const args = { action, note: note.trim() || undefined };
      if (report.kind === 'listing') await listing({ ...args, reportId: report.id as Id<'reports'> });
      else await content({ ...args, reportId: report.id as Id<'contentReports'> });
      onDone(`${report.title} · ${decisions[action]}. Şikâyetçi bilgilendirildi.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Karar kaydedilemedi.');
    } finally { setBusy(false); }
  };
  return <>
    <div className="field"><label>Karar
      <select value={action} disabled={busy} onChange={e => setAction(e.target.value as Action)}>
        <option value="no_action">Yaptırımsız kapat</option>
        {report.target && <option value="warning">Hedef hesaba uyarı gönder</option>}
        {report.listingActive && <option value="removed">İlanı kaldır ve teklifleri reddet</option>}
      </select></label></div>
    <div className="field"><label>Şikâyetçiye iletilecek açıklama (isteğe bağlı)
      <textarea value={note} disabled={busy} maxLength={400} onChange={e => setNote(e.target.value)} /></label></div>
    {error && <p role="alert" className="error">{error}</p>}
    <button className={action === 'removed' ? 'btn danger' : 'btn primary'} disabled={busy || invalid} onClick={submit}>Sonuçlandır ve bildir</button>
  </>;
}
