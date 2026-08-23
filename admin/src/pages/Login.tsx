import { useState, type FormEvent } from 'react';
import { useAuthActions } from '@convex-dev/auth/react';
import { normalizeUsername, usernamePolicyError } from '../../../shared/usernamePolicy';

// Admin girişi (/admin/login). Uygulamayla aynı Convex Auth hesapları; içeri yalnızca
// admin rolü alınır (rol kontrolü App/AdminGate'te). Ayrı domain + ayrı giriş ekranı.
export function Login() {
  const { signIn } = useAuthActions();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const policyError = usernamePolicyError(username);
      if (policyError) throw new Error(policyError);
      await signIn('password', { username: normalizeUsername(username), password, flow: 'signIn' });
    } catch {
      setError('Giriş başarısız. Kullanıcı adı veya şifreyi kontrol et.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <div className="brand">SS</div>
        <h1>Admin Paneli</h1>
        <p className="muted">Sarı Araba yönetim girişi</p>
        <label>KULLANICI ADI</label>
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" placeholder="admin" />
        <label>ŞİFRE</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" placeholder="••••••••" />
        {error ? <div className="error">{error}</div> : null}
        <button className="btn primary" disabled={busy} type="submit">{busy ? 'Giriş yapılıyor…' : 'Giriş Yap'}</button>
      </form>
    </div>
  );
}
