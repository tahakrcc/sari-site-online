import { useState, type ReactNode } from 'react';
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
import { Health } from './pages/Health';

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
  const mfa = useQuery(api.adminMfa.status, {});
  if (me === undefined) return <Center>Profil kontrol ediliyor…</Center>;
  if (!me || me.role === 'player') return <NoAccess />;
  if (mfa === undefined) return <Center>MFA durumu kontrol ediliyor…</Center>;
  if (!mfa.enabled) return <MfaEnrollmentRequired />;
  if (!mfa.verified) return <MfaChallenge />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/models/new" element={<AddModel />} />
        <Route path="/listings/new" element={<CreateListing />} />
        <Route path="/listings/generate" element={<GenerateListings />} />
        <Route path="/players" element={<Players />} />
        <Route path="/players/:playerId" element={<Players />} />
        <Route path="/transactions" element={<Transactions />} />
        <Route path="/moderation" element={<Moderation />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route path="/broadcast" element={<Broadcast />} />
        <Route path="/audit" element={<Audit />} />
        <Route path="/health" element={<Health />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}

function MfaEnrollmentRequired() {
  const { signOut } = useAuthActions();
  return (
    <div className="center card">
      <h1>MFA kurulumu gerekli</h1>
      <p>Admin erişimi kapalı. Authenticator kurulumunu önce mobil uygulamadaki Yönetim Merkezi girişinden tamamla.</p>
      <button className="btn" onClick={() => signOut()}>Çıkış yap</button>
    </div>
  );
}

function MfaChallenge() {
  const verify = useAction(api.adminMfa.verifyChallenge);
  const { signOut } = useAuthActions();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="center">
      <form className="card login" onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        setError('');
        void verify({ code }).catch((caught) => setError(caught instanceof Error ? caught.message : 'Kod doğrulanamadı.')).finally(() => setBusy(false));
      }}>
        <h1>Admin MFA</h1>
        <p className="muted">Authenticator kodunu veya tek kullanımlık kurtarma kodunu gir.</p>
        <input value={code} onChange={(event) => setCode(event.target.value)} autoComplete="one-time-code" autoCapitalize="characters" placeholder="123456 veya ABCD-EFGH" />
        {error ? <div className="error">{error}</div> : null}
        <button className="btn primary" disabled={busy || code.trim().length < 6} type="submit">{busy ? 'Doğrulanıyor…' : 'Doğrula'}</button>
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
