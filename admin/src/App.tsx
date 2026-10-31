import { Component, lazy, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { Authenticated, AuthLoading, Unauthenticated, useAction, useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';
import { Routes, Route, Navigate } from 'react-router-dom';

import { api } from '../../convex/_generated/api';
import { Layout } from './Layout';
import { Login } from './pages/Login';
import { scheduleDeadline } from './lib/deadline';
const Dashboard = lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const AddModel = lazy(() => import('./pages/AddModel').then(module => ({ default: module.AddModel })));
const CreateListing = lazy(() => import('./pages/AddVehicle').then(module => ({ default: module.CreateListing })));
const GenerateListings = lazy(() => import('./pages/GenerateListings').then(module => ({ default: module.GenerateListings })));
const Players = lazy(() => import('./pages/Players').then(module => ({ default: module.Players })));
const Moderation = lazy(() => import('./pages/Moderation').then(module => ({ default: module.Moderation })));
const Audit = lazy(() => import('./pages/Audit').then(module => ({ default: module.Audit })));
const Broadcast = lazy(() => import('./pages/Broadcast').then(module => ({ default: module.Broadcast })));
const Announcements = lazy(() => import('./pages/Announcements').then(module => ({ default: module.Announcements })));
const Transactions = lazy(() => import('./pages/Transactions').then(module => ({ default: module.Transactions })));
const StorePurchases = lazy(() => import('./pages/StorePurchases').then(module => ({ default: module.StorePurchases })));
const Health = lazy(() => import('./pages/Health').then(module => ({ default: module.Health })));
const EmergencyListings = lazy(() => import('./pages/EmergencyListings').then(module => ({ default: module.EmergencyListings })));
const SystemBuyer = lazy(() => import('./pages/SystemBuyer').then(module => ({ default: module.SystemBuyer })));
const SystemSeller = lazy(() => import('./pages/SystemSeller').then(module => ({ default: module.SystemSeller })));
const Auctions = lazy(() => import('./pages/Auctions').then(module => ({ default: module.Auctions })));
const Support = lazy(() => import('./pages/Support').then(module => ({ default: module.Support })));
const MobileRelease = lazy(() => import('./pages/MobileRelease').then(module => ({ default: module.MobileRelease })));
const Brokerage = lazy(() => import('./pages/Brokerage').then(module => ({ default: module.Brokerage })));
const TkChests = lazy(() => import('./pages/TkChests').then(module => ({ default: module.TkChests })));
const TkCollectibles = lazy(() => import('./pages/TkCollectibles').then(module => ({ default: module.TkCollectibles })));
const BattlePass = lazy(() => import('./pages/BattlePass').then(module => ({ default: module.BattlePass })));
const ReleaseFeatures = lazy(() => import('./pages/ReleaseFeatures').then(module => ({ default: module.ReleaseFeatures })));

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
    const refresh = () => setNow(Date.now());
    refresh();
    const cancel = access?.verifiedUntil ? scheduleDeadline(access.verifiedUntil, refresh) : () => {};
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      cancel();
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [access?.verifiedUntil]);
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
        <Route path="/tk-chests" element={<TkChests />} />
        <Route path="/tk-collectibles" element={<TkCollectibles />} />
        <Route path="/battle-pass" element={<BattlePass />} />
        <Route path="/release-features" element={<ReleaseFeatures />} />
        <Route path="/listings/emergency" element={<EmergencyListings />} />
        <Route path="/system-buyer" element={<SystemBuyer />} />
        <Route path="/system-seller" element={<SystemSeller />} />
        <Route path="/auctions" element={<Auctions />} />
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
        <Route path="/mobile-release" element={<MobileRelease />} />
        <Route path="/brokerage" element={<Brokerage />} />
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
