import { useMemo, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

// Toplu rastgele ilan üreteci. İki mod:
//  - Toplam: bir sayı gir, katalogdan rastgele markalarla o kadar ilan üretilir.
//  - Marka başına: her marka için ayrı adet gir, o markanın modellerinden rastgele üretilir.
// Km, fiyat, renk ve gizli durum (boyalı/değişen parça, hasar kaydı, airbag) rastgeleleşir;
// görünür hasar beyanı ilana iliştirilir. Kayıtlı model fotoğrafları ilana eklenir.

const MAX = 200;

export function GenerateListings() {
  const catalog = useQuery(api.catalog.list);
  const generate = useMutation(api.admin.generateRandom);
  const purgeSystemListings = useMutation(api.admin.purgeSystemListings);
  const [purging, setPurging] = useState(false);

  const purge = async () => {
    if (purging) return;
    if (!window.confirm('TÜM sistem ilanları (ve bağlı teklif/favori/mesaj kayıtları) kalıcı olarak silinecek. Oyuncu ilanları ve araçlar korunur. Devam edilsin mi?')) return;
    setErr(''); setMsg(''); setPurging(true);
    try {
      const r = await purgeSystemListings({});
      setMsg(`${r.listings} sistem ilanı silindi ✓ Artık temiz sayfayla üretebilirsin.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Silme başarısız.');
    } finally {
      setPurging(false);
    }
  };

  const brands = useMemo(() => {
    const map = new Map<string, number>();
    for (const c of catalog ?? []) map.set(c.brand, (map.get(c.brand) ?? 0) + 1);
    return [...map.entries()].map(([brand, models]) => ({ brand, models })).sort((a, b) => a.brand.localeCompare(b.brand, 'tr'));
  }, [catalog]);

  const [mode, setMode] = useState<'total' | 'perBrand'>('total');
  const [total, setTotal] = useState(20);
  const [perBrand, setPerBrand] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const perBrandTotal = Object.values(perBrand).reduce((sum, n) => sum + (Number(n) || 0), 0);
  const setBrandCount = (brand: string, count: number) => setPerBrand((prev) => ({ ...prev, [brand]: count }));

  const run = async () => {
    setErr(''); setMsg(''); setBusy(true);
    try {
      let result: { created: number };
      if (mode === 'total') {
        const count = Math.max(1, Math.min(MAX, Math.floor(Number(total) || 0)));
        result = await generate({ kind: 'vehicle-sale', count });
      } else {
        const entries = brands
          .map((b) => ({ brand: b.brand, count: Math.max(0, Math.floor(Number(perBrand[b.brand]) || 0)) }))
          .filter((e) => e.count > 0);
        if (entries.length === 0) { setErr('En az bir markaya adet gir.'); setBusy(false); return; }
        result = await generate({ kind: 'vehicle-sale', perBrand: entries });
      }
      setMsg(`${result.created} ilan üretildi ✓ Uygulamada anında görünür.`);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Üretim başarısız.');
    } finally {
      setBusy(false);
    }
  };

  if (catalog === undefined) return <p className="muted">Yükleniyor…</p>;
  if (brands.length === 0) {
    return (
      <section className="card form">
        <h2>Katalog boş</h2>
        <p className="muted">Rastgele üretim için önce <Link to="/models/new">Marka / Model & 3D Ekle</Link> ile katalog modeli ekleyin.</p>
      </section>
    );
  }

  return (
    <>
      <section className="card form">
        <h2>Üretim modu</h2>
        <div className="seg">
          <button className={'btn' + (mode === 'total' ? ' primary' : '')} onClick={() => setMode('total')}>Toplam (rastgele marka)</button>
          <button className={'btn' + (mode === 'perBrand' ? ' primary' : '')} onClick={() => setMode('perBrand')}>Marka başına</button>
        </div>
        <p className="hint">Km, fiyat, renk ve hasar/boya her araçta rastgele. Kayıtlı model fotoğrafları ilana eklenir. Tek seferde en fazla {MAX} ilan.</p>
      </section>

      {mode === 'total' ? (
        <section className="card form">
          <h2>Toplam adet</h2>
          <Field label={`Kaç ilan üretilsin? (1–${MAX})`}>
            <input type="number" min={1} max={MAX} value={total} onChange={(e) => setTotal(Number(e.target.value))} />
          </Field>
          <p className="hint">{brands.length} markadan rastgele seçilerek üretilir.</p>
        </section>
      ) : (
        <section className="card form">
          <h2>Marka başına adet</h2>
          <table className="tbl">
            <thead><tr><th>Marka</th><th>Model sayısı</th><th>Adet</th></tr></thead>
            <tbody>
              {brands.map((b) => (
                <tr key={b.brand}>
                  <td>{b.brand}</td>
                  <td className="muted">{b.models}</td>
                  <td style={{ width: 120 }}>
                    <input type="number" min={0} max={MAX} value={perBrand[b.brand] ?? 0} onChange={(e) => setBrandCount(b.brand, Number(e.target.value))} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">Toplam: <strong>{perBrandTotal}</strong> ilan (en fazla {MAX}).</p>
        </section>
      )}

      {err ? <div className="error card">{err}</div> : null}
      {msg ? <div className="ok card">{msg}</div> : null}
      <button className="btn primary big" disabled={busy || purging} onClick={run}>
        {busy ? 'Üretiliyor…' : mode === 'total' ? `${Math.max(1, Math.min(MAX, Number(total) || 0))} İlan Üret` : `${Math.min(MAX, perBrandTotal)} İlan Üret`}
      </button>

      <section className="card form" style={{ marginTop: 24, borderColor: 'var(--danger, #c0392b)' }}>
        <h2>Sıfırlama</h2>
        <p className="hint">Tüm sistem ilanlarını (ve bağlı teklif/favori/mesaj kayıtlarını) kalıcı siler. Oyuncu ilanları ve araçlar korunur. Katalogu baştan üretmeden önce kullan.</p>
        <button className="btn danger" disabled={busy || purging} onClick={purge}>
          {purging ? 'Siliniyor…' : 'Tüm Sistem İlanlarını Sil'}
        </button>
      </section>
    </>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <div className="field"><label>{label}</label>{children}</div>;
}
