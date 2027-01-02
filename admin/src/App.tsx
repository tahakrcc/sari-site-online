import { Component, lazy, useEffect, useState, type ErrorInfo, type ReactNode } from 'react';
import { useQuery } from 'convex/react';
import { Authenticated, Unauthenticated, useAuthActions } from './demoSession';
import { Routes, Route, Navigate } from 'react-router-dom';

import { api } from '../convex/_generated/api';
import { Layout } from './Layout';
import { Login } from './pages/Login';
import { scheduleDeadline } from './lib/deadline';
const Market = lazy(() => import('./pages/Market').then(m=>({default:m.Market})));
const Planning = lazy(() => import('./pages/Planning').then(m=>({default:m.Planning})));
const Dashboard = lazy(() => import('./pages/Dashboard').then(module => ({ default: module.Dashboard })));
const Players = lazy(() => import('./pages/Community').then(module => ({ default: module.Players })));
const Moderation = lazy(() => import('./pages/Moderation').then(module => ({ default: module.Moderation })));
const Audit = lazy(() => import('./pages/Market').then(module => ({ default: module.Audit })));
const StorePurchases = lazy(() => import('./pages/StorePurchases').then(module => ({ default: module.StorePurchases })));
const Feedback = lazy(() => import('./pages/Feedback').then(module => ({ default: module.Feedback })));
const Health = lazy(() => import('./pages/Planning').then(module => ({ default: module.Health })));
const Support = lazy(() => import('./pages/Community').then(module => ({ default: module.Support })));
const Brokerage = lazy(() => import('./pages/Brokerage').then(module => ({ default: module.Brokerage })));

export function App() {
  return (
    <>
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
  const [now, setNow] = useState(Date.now());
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
    return <Login />;
  }
  return (
    <AdminErrorBoundary>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/models/new" element={<Market />} />
        <Route path="/tk-chests" element={<Planning />} />
        <Route path="/tk-collectibles" element={<Planning />} />
        <Route path="/battle-pass" element={<Planning />} />
        <Route path="/release-features" element={<Planning />} />
        <Route path="/listings/emergency" element={<Planning />} />
        <Route path="/system-buyer" element={<Market />} />
        <Route path="/system-seller" element={<Market />} />
        <Route path="/auctions" element={<Planning />} />
        <Route path="/listings/new" element={<Market />} />
        <Route path="/listings/generate" element={<Planning />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:playerId" element={<Players />} />
        <Route path="/transactions" element={<Market />} />
        <Route path="/store-purchases" element={<StorePurchases />} />
        <Route path="/support" element={<Support />} />
        <Route path="/moderation" element={<Moderation />} />
        <Route path="/announcements" element={<Planning />} />
        <Route path="/broadcast" element={<Planning />} />
        <Route path="/audit" element={<Audit />} />
        <Route path="/feedback" element={<Feedback />} />
        <Route path="/health" element={<Health />} />
        <Route path="/mobile-release" element={<Planning />} />
        <Route path="/brokerage" element={<Brokerage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
    </AdminErrorBoundary>
  );
}

class AdminErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false, unauthorized: false };

  static getDerivedStateFromError(error: unknown) {
    const unauthorized = error instanceof Error && /ADMIN_ACCESS_CODE_REQUIRED|yalnızca admin/.test(error.message);
    return { failed: true, unauthorized };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Admin ekranı yüklenemedi.', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    if (this.state.unauthorized) return <div className="empty-state card">
      <h2>Yönetici erişimi doğrulanamadı</h2><p>Oturumu yenileyip erişim kodunu kontrol et.</p>
      <button className="btn primary" onClick={() => window.location.reload()}>Yeniden doğrula</button>
    </div>;
    return <div className="empty-state card"><IconFallback /><h2>Bu ekran açılamadı</h2><p>Bağlantı eski veya kayıt artık mevcut olmayabilir.</p><button className="btn primary" onClick={() => { window.location.href = `${import.meta.env.BASE_URL}players`; }}>Oyunculara dön</button></div>;
  }
}

function IconFallback() {
  return <span aria-hidden="true" style={{ fontSize: 28 }}>!</span>;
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
