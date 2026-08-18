import { useState } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Varsayılan başlangıç/bitiş (yerel): +5 dk ve +1 saat.
const toLocalInput = (ms: number) => {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
};

export function Auctions() {
  const vehicles = useQuery(api.adminPanel.grantableVehicles, { search: undefined });
  const createAuction = useMutation(api.auctions.createAuction);

  const [vehicleGameId, setVehicleGameId] = useState('');
  const [startingPrice, setStartingPrice] = useState('');
  const [minimumIncrement, setMinimumIncrement] = useState('10000');
  const [startsAt, setStartsAt] = useState(toLocalInput(Date.now() + 5 * 60000));
  const [endsAt, setEndsAt] = useState(toLocalInput(Date.now() + 60 * 60000));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  const chooseVehicle = (id: string) => {
    setVehicleGameId(id);
    const v = vehicles?.find((x) => x.id === id);
    if (v && !startingPrice) setStartingPrice(String(Math.round(v.marketValue * 0.8)));
  };

  const submit = async () => {
    setMsg(''); setBusy(true);
    try {
      const s = new Date(startsAt).getTime();
      const e = new Date(endsAt).getTime();
      await createAuction({ vehicleGameId, startingPrice: Number(startingPrice), minimumIncrement: Number(minimumIncrement), startsAt: s, endsAt: e });
      setMsg('Açık artırma oluşturuldu ✓'); setVehicleGameId(''); setStartingPrice('');
    } catch (err) { setMsg(err instanceof Error ? err.message : 'Oluşturulamadı'); }
    finally { setBusy(false); }
  };

  return (
    <>
        <section className="card form">
          <h2>Sistem Açık Artırması Oluştur</h2>
          <div className="field"><label>Araç (sistem stoğu)</label>
            {vehicles === undefined ? <p className="muted">Yükleniyor…</p> : vehicles === null ? <p className="error">Yetki yok.</p> : (
              <select value={vehicleGameId} onChange={(e) => chooseVehicle(e.target.value)}>
                <option value="">— araç seç —</option>
                {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} {v.trim} · {v.year} · {fmt(v.marketValue)} ₺ · {v.id}</option>)}
              </select>
            )}
          </div>
          <div className="row2">
            <div className="field"><label>Başlangıç fiyatı (₺)</label><input type="number" value={startingPrice} onChange={(e) => setStartingPrice(e.target.value)} /></div>
            <div className="field"><label>Min. artış (₺)</label><input type="number" value={minimumIncrement} onChange={(e) => setMinimumIncrement(e.target.value)} /></div>
          </div>
          <div className="row2">
            <div className="field"><label>Başlangıç</label><input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} /></div>
            <div className="field"><label>Bitiş</label><input type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} /></div>
          </div>
          {msg ? <p className={msg.includes('✓') ? 'ok' : 'error'}>{msg}</p> : null}
          <button className="btn primary big" disabled={busy || !vehicleGameId || !startingPrice} onClick={submit}>{busy ? 'Oluşturuluyor…' : 'Açık Artırmayı Başlat'}</button>
          <p className="hint">Not: Yalnızca sistem stoğundaki, o an ilanda/açık artırmada olmayan araçlar seçilebilir.</p>
        </section>
      </>
  );
}
