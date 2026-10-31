import { useEffect, useState, type FormEvent } from 'react';
import { useMutation, useQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';
import { compareNativeVersions } from '../../../shared/mobileVersionPolicy';

export function MobileRelease() {
  const policy = useQuery(api.mobileReleasePolicy.current, {});
  const save = useMutation(api.mobileReleasePolicy.setMinimumVersions);
  const [ios, setIos] = useState('');
  const [android, setAndroid] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!policy) return;
    setIos(policy.minIosVersion);
    setAndroid(policy.minAndroidVersion);
  }, [policy?.minIosVersion, policy?.minAndroidVersion]);

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(''); setError('');
    if (compareNativeVersions(ios, ios) === null || compareNativeVersions(android, android) === null) {
      setError('Sürüm numarasını 1.2.3 biçiminde gir.');
      return;
    }
    setBusy(true);
    void save({ minIosVersion: ios, minAndroidVersion: android })
      .then(() => setMessage('Güncelleme eşiği kaydedildi.'))
      .catch(cause => setError(cause instanceof Error ? cause.message : 'Kaydedilemedi.'))
      .finally(() => setBusy(false));
  }

  return <>
    <p className="muted">Mağazada yayımlanmış en eski izin verilen sürümü belirle. Eşiğin altındaki uygulama bulanık bir güncelleme ekranı gösterir ve mağazaya yönlendirir.</p>
    <p className="muted">Yeni sürüm mağazada erişilebilir olmadan eşiği yükseltme. Bu ekran yalnızca sürüm kontrolü içeren uygulama sürümlerinde çalışır.</p>
    {message ? <div className="ok card" role="status">{message}</div> : null}
    {error ? <div className="error card" role="alert">{error}</div> : null}
    <form className="card form" onSubmit={submit}>
      <h2>En düşük mobil sürüm</h2>
      <div className="row2">
        <label>iPhone (App Store)<input value={ios} onChange={event => setIos(event.target.value.trim())} placeholder="1.0.9" required /></label>
        <label>Android (Play Store)<input value={android} onChange={event => setAndroid(event.target.value.trim())} placeholder="1.0.9" required /></label>
      </div>
      <button className="btn primary" type="submit" disabled={busy || !policy}>{busy ? 'Kaydediliyor…' : 'Eşiği kaydet'}</button>
    </form>
  </>;
}
