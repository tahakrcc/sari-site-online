import { useState, type FormEvent } from 'react';
import { useAuthActions } from '@convex-dev/auth/react';
import { obtainAdminAuthVerification } from '../authProof';
// Yönetim panelinin ayrı kimlik bilgileri Convex ortamında doğrulanır.
export function Login() {
  const { signIn } = useAuthActions();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const identifier = username.trim().toLowerCase();
      try {
        await signIn('admin-portal', { username: identifier, password, flow: 'signIn' });
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause ?? '');
        if (!message.includes('AUTH_CHALLENGE_REQUIRED')) throw cause;
        const verification = await obtainAdminAuthVerification();
        await signIn('admin-portal', { username: identifier, password, flow: 'signIn', ...verification });
      }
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
        <input value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" placeholder="tk" />
        <label>ŞİFRE</label>
        <div className="password-field">
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            placeholder="••••••••"
          />
          <button
            className="password-toggle"
            type="button"
            aria-label={showPassword ? 'Şifreyi gizle' : 'Şifreyi göster'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((visible) => !visible)}
          >
            <span aria-hidden="true">{showPassword ? '◉' : '◎'}</span>
            {showPassword ? 'Gizle' : 'Göster'}
          </button>
        </div>
        {error ? <div className="error">{error}</div> : null}
        <button className="btn primary" disabled={busy} type="submit">{busy ? 'Giriş yapılıyor…' : 'Giriş Yap'}</button>
      </form>
    </div>
  );
}
