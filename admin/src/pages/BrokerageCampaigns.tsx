import { useEffect, useState } from 'react';
import { campaignLocalTime, campaignTimestamp } from '../../shared/brokerageCampaignTime';

type Draft = { name: string; startsAt: number; endsAt: number; priority: number; candidateIds: string[] };
type Row = Draft & { id: number; revision: number; status: 'draft' | 'published' | 'disabled' };
type Report = { valid: boolean; overlaps: Row[] };
const status = { draft: 'Taslak', published: 'Yayında', disabled: 'Kapalı' };
const empty = { name: '', start: '', end: '', priority: '0', pool: '' };

function formFor(row: Row | null) {
  return row ? {
    name: row.name, start: campaignLocalTime(row.startsAt), end: campaignLocalTime(row.endsAt),
    priority: String(row.priority), pool: row.candidateIds.join('\n')
  } : empty;
}

async function request<T>(path = '', data?: object): Promise<T> {
  const response = await fetch('/api/campaigns' + path, data ? {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  } : {});
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error('Kampanya servisi çalışmıyor. Java sunucusunu kontrol edin.');
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'İstek tamamlanamadı.');
  return result;
}

export function BrokerageCampaigns() {
  const [rows, setRows] = useState<Row[]>([]);
  const [selected, setSelected] = useState<Row | null>(null);
  const [form, setForm] = useState(empty);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [report, setReport] = useState<Report | null>(null);
  const original = formFor(selected);
  const changed = (Object.keys(form) as (keyof typeof form)[]).some(k => form[k] !== original[k]);
  const locked = busy || (selected !== null && selected.status !== 'draft');

  useEffect(() => {
    let active = true;
    request<Row[]>().then(data => { if (active) setRows(data); })
      .catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, []);

  async function choose(row: Row | null) {
    setSelected(row);
    setForm(formFor(row));
    setError('');
    setReport(null);
    if (row?.status === 'draft') setReport(await request<Report>('/check', row));
  }

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (e) { setError(e instanceof Error ? e.message : 'İşlem tamamlanamadı.'); }
    finally { setBusy(false); }
  }

  function open(row: Row | null) {
    if (!changed || window.confirm('Kaydedilmemiş değişiklikler bırakılsın mı?')) void run(() => choose(row));
  }

  async function save(path: string, payload: object) {
    const saved = await request<Row>(path, payload);
    setRows(await request<Row[]>());
    await choose(saved);
  }

  function submit() {
    const startsAt = campaignTimestamp(form.start);
    const endsAt = campaignTimestamp(form.end);
    if (startsAt === null || endsAt === null || startsAt >= endsAt) {
      setError('Geçerli bir tarih girin. Bitiş başlangıçtan sonra olmalı.');
      return;
    }
    if (!/^\d+$/.test(form.priority) || Number(form.priority) > 1000) {
      setError('Öncelik 0 ile 1000 arasında bir tam sayı olmalı.');
      return;
    }
    void run(() => save('', {
      id: selected?.id, revision: selected?.revision ?? 0, name: form.name.trim(),
      startsAt, endsAt, priority: Number(form.priority), candidateIds: form.pool.split(/[\s,]+/).filter(Boolean)
    }));
  }

  function change(action: 'publish' | 'disable') {
    if (!selected || !window.confirm(action === 'publish' ? 'Test kampanyası yayımlansın mı?' : 'Test kampanyası kapatılsın mı?')) return;
    void run(() => save('/' + action, { id: selected.id, revision: selected.revision }));
  }

  function field(key: keyof typeof form) {
    return {
      value: form[key], disabled: locked,
      onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setError('');
        setForm({ ...form, [key]: e.target.value });
      },
    };
  }

  return <section className="card stack" aria-label="Özel araç kampanyaları">
    <h3>Özel araç saatleri</h3>
    <p className="muted">Saatler Türkiye saatidir (UTC+3). Kampanyalar yalnızca test veritabanına kaydedilir.</p>
    <button className="btn" disabled={busy} onClick={() => open(null)}>Yeni taslak</button>
    {rows.map(row => <button className="btn" key={row.id} disabled={busy} aria-pressed={selected?.id === row.id}
      onClick={() => open(row)}>{row.name} · {status[row.status]}</button>)}
    <label>Ad<input aria-label="Kampanya adı" maxLength={80} {...field('name')}/></label>
    <label>Başlangıç<input aria-label="Kampanya başlangıcı" type="datetime-local" {...field('start')}/></label>
    <label>Bitiş<input aria-label="Kampanya bitişi" type="datetime-local" {...field('end')}/></label>
    <label>Öncelik · 0–1000<input aria-label="Kampanya önceliği" inputMode="numeric" {...field('priority')}/></label>
    <label>Araç kimlikleri · satır başına bir<textarea aria-label="Kampanya aday havuzu" {...field('pool')}/></label>
    <small>En fazla 40 farklı araç seçilebilir. Alan boşsa kampanya tüm araçları kapsar.</small>
    <button className="btn" disabled={locked || !form.name.trim()} onClick={submit}>Taslağı kaydet</button>
    {report && !changed && <p role="status">{report.valid ? 'Tarih ve araç kontrolü geçti.'
      : 'Çakışan kampanyalar: ' + report.overlaps.map(r => r.name).join(', ')}</p>}
    {selected?.status === 'draft' && <button className="btn primary" disabled={busy || changed || !report?.valid}
      onClick={() => change('publish')}>Doğrulanan taslağı yayınla</button>}
    {selected?.status === 'published' && <button className="btn" disabled={busy}
      onClick={() => change('disable')}>Kampanyayı kapat</button>}
    {error && <p role="alert" className="error">{error}</p>}
  </section>;
}
