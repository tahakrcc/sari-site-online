import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

export function Announcements() {
  const list = useQuery(api.announcements.listAll);
  const create = useMutation(api.announcements.create);
  const setActive = useMutation(api.announcements.setActive);

  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [kind, setKind] = useState<'info' | 'poll'>('info');
  const [optionsText, setOptionsText] = useState('');
  const [notify, setNotify] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const submit = async () => {
    setMsg(''); setBusy(true);
    try {
      const options = kind === 'poll' ? optionsText.split('\n').map((s) => s.trim()).filter(Boolean) : undefined;
      await create({ title: title.trim(), body: body.trim(), kind, options, notify });
      setMsg('Yayınlandı ✓'); setTitle(''); setBody(''); setOptionsText('');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Hata'); }
    finally { setBusy(false); }
  };

  return (
    <>
        <section className="card form">
          <h2>Yeni Duyuru / Anket</h2>
          <div className="field"><label>Tür</label>
            <select value={kind} onChange={(e) => setKind(e.target.value as 'info' | 'poll')}><option value="info">Duyuru</option><option value="poll">Anket</option></select>
          </div>
          <div className="field"><label>Başlık</label><input value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>Metin</label><textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} /></div>
          {kind === 'poll' && <div className="field"><label>Seçenekler (her satıra bir tane)</label><textarea rows={4} value={optionsText} onChange={(e) => setOptionsText(e.target.value)} placeholder={'Seçenek A\nSeçenek B\nSeçenek C'} /></div>}
          <label className="checkline"><input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} /> Tüm oyunculara bildirim gönder</label>
          {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
          <button className="btn primary big" disabled={busy || !title.trim() || !body.trim() || (kind === 'poll' && optionsText.split('\n').filter((s) => s.trim()).length < 2)} onClick={submit}>{busy ? 'Yayınlanıyor…' : 'Yayınla'}</button>
        </section>

        <section className="card">
          <h2>Yayındakiler</h2>
          {list === undefined ? <p className="muted">Yükleniyor…</p> : list === null ? <p className="error">Yetki yok.</p> : list.length === 0 ? <p className="muted">Kayıt yok.</p> : (
            <div className="list-col">
              {list.map((a) => (
                <div key={a.id} className="card report">
                  <div className="dmg-head">
                    <div><strong>{a.title}</strong> <span className="soon">{a.kind === 'poll' ? 'anket' : 'duyuru'}</span> {a.active ? <span className="ok">● aktif</span> : <span className="muted">● kapalı</span>}</div>
                    <button className="btn" onClick={() => setActive({ announcementId: a.id, active: !a.active })}>{a.active ? 'Kapat' : 'Aç'}</button>
                  </div>
                  <p className="muted">{a.body}</p>
                  {a.kind === 'poll' && <p className="muted">Toplam {a.totalVotes} oy · {a.counts.map((c, i) => `Seçenek ${i + 1}: ${c}`).join(' · ')}</p>}
                </div>
              ))}
            </div>
          )}
        </section>
      </>
  );
}
