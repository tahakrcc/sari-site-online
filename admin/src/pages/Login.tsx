import { useState, type FormEvent } from 'react';
import { useAuthActions } from '@convex-dev/auth/react';

// Admin girişi (/admin/login). Uygulamayla aynı Convex Auth hesapları; içeri yalnızca
// admin rolü alınır (rol kontrolü App/AdminGate'te). Ayrı domain + ayrı giriş ekranı.
export function Login() {
  const { signIn } = useAuthActions();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await signIn('password', { email: email.trim(), password, flow: 'signIn' });
    } catch {
      setError('Giriş başarısız. E-posta/şifreyi kontrol et.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="center">
      <form className="card login" onSubmit={submit}>
        <div className="brand">SS</div>
        <h1>Admin Paneli</h1>
        <p className="muted">Sarı Site Online yönetim girişi</p>
        <label>E-POSTA</label>
        <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="username" placeholder="admin@ornek.com" />
        <label>ŞİFRE</label>
        <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" autoComplete="current-password" placeholder="••••••••" />
        {error ? <div className="error">{error}</div> : null}
        <button className="btn primary" disabled={busy} type="submit">{busy ? 'Giriş yapılıyor…' : 'Giriş Yap'}</button>
      </form>
    </div>
  );
}
