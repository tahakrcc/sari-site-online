import { Component, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { Authenticated, AuthLoading, Unauthenticated, useAction, useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { Routes, Route, Navigate } from 'react-router-dom';

import { api } from '../../convex/_generated/api';
import { Layout } from './Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { AddModel } from './pages/AddModel';
import { CreateListing } from './pages/AddVehicle';
import { GenerateListings } from './pages/GenerateListings';
import { Players } from './pages/Players';
import { Moderation } from './pages/Moderation';
import { Audit } from './pages/Audit';
import { Broadcast } from './pages/Broadcast';
import { Announcements } from './pages/Announcements';
import { Transactions } from './pages/Transactions';
import { StorePurchases } from './pages/StorePurchases';
import { Health } from './pages/Health';
import { EmergencyListings } from './pages/EmergencyListings';
import { Support } from './pages/Support';

export function App() {
  return (
    <>
      <AuthLoading>
        <Center>Oturum kontrol ediliyor…</Center>
      </AuthLoading>
      <Unauthenticated>
        <Login />
      </Unauthenticated>
      <Authenticated>
        <AdminGate />
      </Authenticated>
    </>
  );
}

// Giriş yapılmış olsa bile yalnızca admin rolü paneli açar.
function AdminGate() {
  const me = useQuery(api.players.me);
  const access = useQuery(api.adminAccess.status, {});
  const createLoginContextChallenge = useAction(api.adminAccess.createLoginContextChallenge);
  const saveLoginContext = useAction(api.adminAccess.saveLoginContext);
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    if (!me || me.role === 'player') return;
    void createLoginContextChallenge({})
      .then(({ challenge }) => fetch(`/api/admin-login-context?challenge=${encodeURIComponent(challenge)}`, { cache: 'no-store' }))
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('Bağlantı bilgisi alınamadı.')))
      .then((context) => saveLoginContext(context))
      .catch(() => undefined);
  }, [me?.id, me?.role, createLoginContextChallenge, saveLoginContext]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  if (me === undefined) return <Center>Profil kontrol ediliyor…</Center>;
  if (!me || me.role === 'player') return <NoAccess />;
  if (access === undefined) return <Center>Yönetici oturumu kontrol ediliyor…</Center>;
  if (!access.verified || !access.verifiedUntil || access.verifiedUntil <= now) {
    return <AccessCodeChallenge />;
  }
  return (
    <AdminErrorBoundary>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/models/new" element={<AddModel />} />
        <Route path="/listings/emergency" element={<EmergencyListings />} />
        <Route path="/listings/new" element={<CreateListing />} />
        <Route path="/listings/generate" element={<GenerateListings />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:playerId" element={<Players />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/store-purchases" element={<StorePurchases />} />
        <Route path="/support" element={<Support />} />
        <Route path="/moderation" element={<Moderation />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route path="/broadcast" element={<Broadcast />} />
        <Route path="/audit" element={<Audit />} />
        <Route path="/health" element={<Health />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </AdminErrorBoundary>
  );
}

class AdminErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Admin ekranı yüklenemedi.', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return <div className="empty-state card"><IconFallback /><h2>Bu ekran açılamadı</h2><p>Bağlantı eski veya kayıt artık mevcut olmayabilir.</p><button className="btn primary" onClick={() => { window.location.href = `${import.meta.env.BASE_URL}players`; }}>Oyunculara dön</button></div>;
  }
}

function IconFallback() {
  return <span aria-hidden="true" style={{ fontSize: 28 }}>!</span>;
}

function AccessCodeChallenge() {
  const verify = useAction(api.adminAccess.redeemCode);
  const { signOut } = useAuthActions();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [lockedUntil, setLockedUntil] = useState<number>();
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);
  const lockedSeconds = lockedUntil && lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;
  return (
    <div className="center">
      <form className="card login" onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void verify({ code }).then((result) => {
          if (result.ok) return;
          setLockedUntil(result.lockedUntil);
          setError(result.lockedUntil ? 'Çok fazla yanlış deneme yapıldı.' : `Kod yanlış veya süresi doldu. Kalan deneme: ${result.attemptsRemaining}`);
        }).catch((caught) => setError(caught instanceof Error ? caught.message : 'Kod doğrulanamadı.')).finally(() => setBusy(false));
      }}>
        <h1>Yönetici Kodu</h1>
        <p className="muted">Mobil uygulamada Profil → Yönetici Girişi ekranında görünen 8 haneli kodu gir.</p>
        <input value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" autoComplete="one-time-code" placeholder="12345678" />
        {lockedSeconds > 0 ? <div className="error">Yeni deneme için {lockedSeconds} saniye bekle.</div> : null}
        {error ? <div className="error">{error}</div> : null}
        <button className="btn primary" disabled={busy || code.length !== 8 || lockedSeconds > 0} type="submit">{busy ? 'Doğrulanıyor…' : 'Panele Gir'}</button>
        <button className="btn" type="button" onClick={() => signOut()}>Çıkış yap</button>
      </form>
    </div>
  );
}

function NoAccess() {
  const { signOut } = useAuthActions();
  return (
    <div className="center card">
      <h1>Yetkin yok</h1>
      <p>Bu panel yalnızca admin hesaplarına açıktır.</p>
      <button className="btn" onClick={() => signOut()}>Çıkış yap</button>
    </div>
  );
}

function Center({ children }: { children: ReactNode }) {
  return <div className="center">{children}</div>;
}
