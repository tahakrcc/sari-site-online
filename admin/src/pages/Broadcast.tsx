import { useState } from 'react';
import { useMutation } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

export function Broadcast() {
  const broadcast = useMutation(api.adminPanel.broadcast);
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [cash, setCash] = useState('');
  const [xp, setXp] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const send = async () => {
    setMsg(''); setBusy(true);
    try {
      await broadcast({ title: title.trim(), message: message.trim(), cash: cash ? Number(cash) : undefined, xp: xp ? Number(xp) : undefined });
      setMsg('Tüm oyunculara gönderildi ✓'); setTitle(''); setMessage(''); setCash(''); setXp('');
    } catch (e) { setMsg(e instanceof Error ? e.message : 'Gönderilemedi'); }
    finally { setBusy(false); }
  };

  return (
    <>
        <section className="card form">
          <h2>Tüm oyunculara bildirim</h2>
          <div className="field"><label>Başlık</label><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Hafta sonu etkinliği" /></div>
          <div className="field"><label>Mesaj</label><textarea value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Oyunculara iletilecek mesaj" rows={4} /></div>
          <div className="row2">
            <div className="field"><label>Bakiye ödülü (opsiyonel)</label><input type="number" value={cash} onChange={(e) => setCash(e.target.value)} placeholder="0" /></div>
            <div className="field"><label>XP ödülü (opsiyonel)</label><input type="number" value={xp} onChange={(e) => setXp(e.target.value)} placeholder="0" /></div>
          </div>
          {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
          <button className="btn primary big" disabled={busy || !title.trim() || !message.trim()} onClick={send}>{busy ? 'Gönderiliyor…' : 'Gönder'}</button>
        </section>
      </>
  );
}
