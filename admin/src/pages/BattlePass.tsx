import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { BP_LEVELS, BP_REWARDS, BP_XP_PER_LEVEL } from '../../../shared/battlePass';
import type { Id } from '../../../convex/_generated/dataModel';

function rewardText(level: number) {
  return BP_REWARDS[level - 1].rewards.map(reward => {
    if (reward.kind === 'cash') return `${reward.amount.toLocaleString('tr-TR')} ₺`;
    if (reward.kind === 'tk') return `${reward.amount} TK`;
    if (reward.kind === 'promotion') return `${reward.amount} öne çıkarma hakkı`;
    if (reward.kind === 'chest') return reward.tier === 'city' ? 'Şehir Sandığı' : 'Garaj Sandığı';
    if (reward.kind === 'badge') return 'Sezon rozeti';
    return 'Sezon çerçevesi';
  }).join(' + ');
}

export function BattlePass() {
  const seasons = useQuery(api.battlePass.adminSeasons, {});
  const saveDraft = useMutation(api.battlePass.saveDraft);
  const launch = useMutation(api.battlePass.launch);
  const [key, setKey] = useState('bp-season-one');
  const [title, setTitle] = useState('Battle Pass · Sezon 1');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const save = async () => {
    setBusy(true); setMessage('');
    try { await saveDraft({ key, title }); setMessage('Taslak kaydedildi.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Taslak kaydedilemedi.'); }
    finally { setBusy(false); }
  };
  const start = async (seasonId: Id<'battlePassSeasons'>) => {
    if (!window.confirm('Sezonu şimdi 8 haftalığına başlatmak istiyor musun? Şehir ve Garaj sandıklarının mevcut yayımlanmış havuzları bu sezon için sabitlenecek.')) return;
    setBusy(true); setMessage('');
    try { await launch({ seasonId }); setMessage('Sezon başlatıldı.'); }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Sezon başlatılamadı.'); }
    finally { setBusy(false); }
  };
  return <div className="bp-admin">
    <header><p className="eyebrow">OYUN YÖNETİMİ</p><h1>Battle Pass</h1>
      <p>8 hafta · {BP_LEVELS} seviye · seviye başına {BP_XP_PER_LEVEL} XP. Sandık havuzları sezon başlarken sabitlenir.</p></header>
    <section className="panel"><h2>Yeni sezon taslağı</h2>
      <div className="bp-fields"><label>Sezon anahtarı<input value={key} onChange={event => setKey(event.target.value)} maxLength={32} /></label>
        <label>Oyuncuya görünen ad<input value={title} onChange={event => setTitle(event.target.value)} maxLength={60} /></label></div>
      <button className="btn btn-primary" disabled={busy} onClick={() => void save()}>Taslağı kaydet</button>
      <p className="bp-note">Başlatmadan önce TK Sandıkları bölümünde Şehir ve Garaj sandıklarını yayımla.</p>
    </section>
    {message ? <p role="status" className="bp-message">{message}</p> : null}
    <section className="panel"><h2>Sezonlar</h2>
      {seasons?.map(season => <div className="bp-season" key={season._id}>
        <div><strong>{season.title}</strong><small>{season.key} · {season.status === 'draft' ? 'Taslak' : season.status === 'active' ? 'Aktif' : 'Bitti'}</small>
          {season.status === 'active' ? <small>Bitiş: {new Date(season.endsAt).toLocaleString('tr-TR')}</small> : null}</div>
        {season.status === 'draft' ? <button className="btn" disabled={busy} onClick={() => void start(season._id)}>Sezonu başlat</button> : null}
      </div>)}
      {seasons && !seasons.length ? <p>Henüz sezon yok.</p> : null}
    </section>
    <section className="panel"><h2>Ödül çizelgesi</h2><p>Bu sürümde tüm oyuncular için tek ücretsiz ödül yolu vardır.</p>
      <div className="bp-rewards">{BP_REWARDS.map(row => <div key={row.level}><b>{row.level}. seviye</b><span>{rewardText(row.level)}</span></div>)}</div></section>
    <style>{`.bp-admin{display:grid;gap:18px}.bp-admin header h1{margin:4px 0}.bp-admin .eyebrow{color:var(--yellow);font-weight:800;letter-spacing:1px}.bp-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;margin:14px 0}.bp-fields label{display:grid;gap:5px;font-weight:700}.bp-fields input{padding:10px;border:1px solid var(--line);border-radius:7px}.bp-note{color:var(--muted);font-size:13px}.bp-message{padding:11px;border:1px solid var(--line);background:var(--surface-2);color:var(--ink);border-radius:7px}.bp-season{display:flex;justify-content:space-between;gap:16px;align-items:center;padding:13px 0;border-top:1px solid var(--line)}.bp-season div{display:grid;gap:3px}.bp-season small{color:var(--muted)}.bp-rewards{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px}.bp-rewards>div{display:grid;gap:4px;background:var(--surface-2);border:1px solid var(--line);padding:10px;border-radius:7px}.bp-rewards span{color:var(--muted);font-size:13px}@media(max-width:600px){.bp-season{align-items:flex-start;flex-direction:column}}`}</style>
  </div>;
}
