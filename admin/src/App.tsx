import type { ReactNode } from 'react';
import { Authenticated, AuthLoading, Unauthenticated, useQuery } from 'convex/react';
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
import { Auctions } from './pages/Auctions';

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
  if (me === undefined) return <Center>Profil kontrol ediliyor…</Center>;
  if (!me || me.role !== 'admin') return <NoAccess />;
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Dashboard />} />
        <Route path="/models/new" element={<AddModel />} />
        <Route path="/listings/new" element={<CreateListing />} />
        <Route path="/listings/generate" element={<GenerateListings />} />
        <Route path="/players" element={<Players />} />
        <Route path="/moderation" element={<Moderation />} />
        <Route path="/announcements" element={<Announcements />} />
        <Route path="/auctions" element={<Auctions />} />
        <Route path="/broadcast" element={<Broadcast />} />
        <Route path="/audit" element={<Audit />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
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
