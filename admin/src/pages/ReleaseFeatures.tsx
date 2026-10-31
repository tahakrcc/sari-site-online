import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';

const features = [
  { key: 'brokerage', value: 'brokerage', label: 'Simsarlık', note: 'Arama havuzu ve ayarlar hazırlandıktan sonra aç.' },
  { key: 'battlePass', value: 'battle_pass', label: 'Battle Pass', note: 'Aktif sezon ve ödüller hazırlandıktan sonra aç.' },
  { key: 'tkEvent', value: 'tk_event', label: 'TK Etkinliği', note: 'Görevler ve TK Jetonu ayarları hazırlandıktan sonra aç.' },
] as const;

export function ReleaseFeatures() {
  const state = useQuery(api.releaseFeatures.adminState, {});
  const setEnabled = useMutation(api.releaseFeatures.setEnabled);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState('');

  return <section className="release-features">
    <header><p className="eyebrow">MOBİL ÖZELLİKLER</p><h1>Uzaktan açma</h1><p>Üç özelliği yeni mobil sürüm yüklendikten sonra buradan ayrı ayrı açıp kapatabilirsin.</p></header>
    {features.map(feature => <div className="release-feature" key={feature.key}>
      <div><strong>{feature.label}</strong><p>{feature.note}</p><small>{state?.[feature.key] ? 'Oyunculara açık' : 'Oyunculara kapalı'}</small></div>
      <button className="btn" type="button" disabled={!state || busy !== null} onClick={async () => {
        if (!state) return;
        setBusy(feature.key); setMessage('');
        try { await setEnabled({ feature: feature.value, enabled: !state[feature.key] }); }
        catch (error) { setMessage(error instanceof Error ? error.message : `${feature.label} durumu değiştirilemedi.`); }
        finally { setBusy(null); }
      }}>{busy === feature.key ? 'Kaydediliyor…' : state?.[feature.key] ? 'Kapat' : 'Aç'}</button>
    </div>)}
    {message ? <p role="alert">{message}</p> : null}
    <style>{`.release-features{display:grid;gap:18px}.release-features header p{color:var(--muted)}.release-feature{display:flex;align-items:center;justify-content:space-between;gap:20px;padding:18px;border:1px solid var(--line);border-radius:10px;background:var(--surface-2)}.release-feature strong{font-size:17px}.release-feature p{margin:6px 0;color:var(--muted)}.release-feature small{font-weight:700}.release-feature button{min-width:90px}@media(max-width:600px){.release-feature{align-items:flex-start;flex-direction:column}}`}</style>
  </section>;
}
