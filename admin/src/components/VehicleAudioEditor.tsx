import { useEffect, useRef, useState } from 'react';
import { useAction, useMutation, useQuery } from 'convex/react';
import { api } from '../../convex/_generated/api';
import { ENGINE_PROFILES, defaultEngineProfile, synthesizeEngineStart, type AudioVehicle, type EngineProfile } from '../../shared/vehicleAudio';
type Slot = 'startup' | 'idle' | 'drive';
export function VehicleAudioEditor({ car }: { car: AudioVehicle }) {
  const slug = car.model3d ?? '';
  const saved = useQuery(api.vehicleAudio.get, slug ? { slug } : 'skip');
  const save = useMutation(api.vehicleAudio.save), remove = useMutation(api.vehicleAudio.removeClip), upload = useAction(api.vehicleAudioUpload.upload);
  const [profile, setProfile] = useState<EngineProfile>(defaultEngineProfile(car));
  const [volume, setVolume] = useState(.65), [busy, setBusy] = useState(false), [message, setMessage] = useState('');
  const context = useRef<AudioContext | null>(null), element = useRef<HTMLAudioElement | null>(null);
  const stop = () => { element.current?.pause(); element.current = null; if (context.current) void context.current.close().catch(() => {}); context.current = null; };
  useEffect(() => { if (saved !== undefined) { setProfile(saved?.profile ?? defaultEngineProfile(car)); setVolume(saved?.volume ?? .65); } }, [saved, slug]);
  useEffect(() => () => stop(), []);
  useEffect(() => { const hide = () => { if (document.hidden) stop(); }; document.addEventListener('visibilitychange', hide); return () => document.removeEventListener('visibilitychange', hide); }, []);
  const preview = async (url?: string) => {
    stop();
    try {
      if (url) { const audio = new Audio(url); element.current = audio; audio.volume = volume; await audio.play(); }
      else {
        const ctx = new AudioContext(); context.current = ctx; await ctx.resume();
        if (context.current !== ctx) return;
        const pcm = synthesizeEngineStart(profile, ctx.sampleRate), buffer = ctx.createBuffer(1, pcm.length, ctx.sampleRate);
        buffer.copyToChannel(pcm, 0);
        const source = ctx.createBufferSource(), gain = ctx.createGain(); source.buffer = buffer; gain.gain.value = volume;
        source.connect(gain).connect(ctx.destination); source.onended = () => { if (context.current === ctx) stop(); }; source.start();
      }
    } catch { setMessage('Ses oynatılamadı. Tekrar deneyin.'); }
  };
  const perform = async (work: () => Promise<unknown>) => {
    if (busy) return; setBusy(true); setMessage(''); stop();
    try { await work(); setMessage('Motor sesi kaydedildi.'); } catch (error) { setMessage(error instanceof Error ? error.message : 'Kaydedilemedi.'); }
    finally { setBusy(false); }
  };
  const selectFile = async (file: File, slot: Slot) => {
    if (file.size > 1_000_000) { setMessage('Dosya en fazla 1 MB olabilir.'); return; }
    await perform(async () => {
      await save({ slug, profile, volume });
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1]); reader.onerror = reject; reader.readAsDataURL(file);
      });
      await upload({ slug, slot, base64 });
    });
  };
  return <section className="card" style={{ marginTop: 20 }}>
    <h3>Motor sesi</h3>
    <p className="hint">Sürüş ve ödül ekranlarında aynı profil kullanılır. Önce 3D modeli kaydedin. Ses kayıtları size ait veya uygun lisanslı olmalıdır.</p>
    <div className="field"><label>Ses profili</label><select value={profile} disabled={busy} onChange={e => setProfile(e.target.value as EngineProfile)}>
      {Object.entries(ENGINE_PROFILES).map(([key, value]) => <option key={key} value={key}>{value.label}</option>)}
    </select></div>
    <div className="field"><label>Ses seviyesi: %{Math.round(volume * 100)}</label><input aria-label="Motor sesi seviyesi" type="range" min="0" max="100" disabled={busy} value={volume * 100} onChange={e => setVolume(Number(e.target.value) / 100)} /></div>
    <button type="button" className="btn" onClick={() => void preview()}>Profili dinle</button>{' '}
    <button type="button" className="btn" onClick={stop}>Durdur</button>{' '}
    <button type="button" className="btn primary" disabled={busy || !slug || saved === undefined} onClick={() => void perform(() => save({ slug, profile, volume }))}>Ses profilini kaydet</button>
    {(['startup', 'idle', 'drive'] as const).map(slot => {
      const url = saved?.[`${slot}Url`];
      return <div className="field" key={slot} style={{ marginTop: 16 }}>
        <label>{slot === 'startup' ? 'Çalıştırma / ödül sesi (1,5–2 sn)' : slot === 'idle' ? 'Rölanti döngüsü (1–6 sn)' : 'Gaz / sürüş döngüsü (1–6 sn)'}</label>
        <input aria-label={`${slot} WAV yükle`} type="file" accept=".wav,audio/wav" disabled={busy || !slug} onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void selectFile(file, slot); }} />
        {url ? <><button type="button" className="btn" onClick={() => void preview(url)}>Kaydı dinle</button>{' '}<button type="button" className="btn" disabled={busy} onClick={() => void perform(() => remove({ slug, slot }))}>Varsayılana dön</button></> : <small>Profilin özgün üretilmiş sesi kullanılıyor.</small>}
      </div>;
    })}
    <p className="hint">16-bit PCM WAV, mono/stereo, 16–48 kHz, en fazla 1 MB. Döngü kayıtlarının başlangıcı ve sonu uyumlu olmalı.</p>
    {message ? <p role="status">{message}</p> : null}
  </section>;
}
