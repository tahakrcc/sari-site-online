import { useState, type FormEvent } from 'react';
import { useAuthActions } from '../demoSession';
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
      await signIn(identifier, password);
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
        <p className="muted">Yerel deneme hesabı · demo / demo</p>
        <label htmlFor="username">KULLANICI ADI</label>
        <input id="username" value={username} onChange={(e) => setUsername(e.target.value)} autoCapitalize="none" autoComplete="username" placeholder="demo" />
        <label htmlFor="password">ŞİFRE</label>
        <div className="password-field">
          <input
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            id="password" type={showPassword ? 'text' : 'password'}
            autoComplete="off"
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
