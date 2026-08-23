import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { useAuthActions } from '@convex-dev/auth/react';

import { api } from '../../convex/_generated/api';

const NAV: { to: string; label: string; icon: string; end?: boolean; group?: string }[] = [
  { to: '/', label: 'Panel', icon: '▚', end: true },
  { to: '/models/new', label: 'Marka / Model & 3D', icon: '◆', group: 'Katalog' },
  { to: '/listings/new', label: 'İlan Oluştur', icon: '＋' },
  { to: '/listings/generate', label: 'Toplu Üretici', icon: '🎲' },
  { to: '/players', label: 'Oyuncular', icon: '☺', group: 'Yönetim' },
  { to: '/transactions', label: 'İşlem Geçmişi', icon: '₺' },
  { to: '/moderation', label: 'Moderasyon', icon: '⚑' },
  { to: '/announcements', label: 'Duyuru / Anket', icon: '◈' },
  { to: '/broadcast', label: 'Toplu Bildirim', icon: '✉' },
  { to: '/audit', label: 'Denetim Günlüğü', icon: '≣', group: 'Sistem' },
  { to: '/health', label: 'Operasyon Sağlığı', icon: '♥' },
];

const TITLES: Record<string, string> = {
  '/': 'Genel Bakış',
  '/models/new': 'Marka / Model & 3D Ekle',
  '/listings/new': 'İlan Oluştur',
  '/listings/generate': 'Toplu Rastgele Üretici',
  '/players': 'Oyuncular',
  '/transactions': 'İşlem Geçmişi',
  '/moderation': 'Moderasyon',
  '/announcements': 'Duyuru / Anket',
  '/broadcast': 'Toplu Bildirim',
  '/audit': 'Denetim Günlüğü',
  '/health': 'Operasyon Sağlığı',
};

export function Layout() {
  const me = useQuery(api.players.me);
  const { signOut } = useAuthActions();
  const { pathname } = useLocation();

  return (
    <div className="admin">
      <aside className="sidebar">
        <div className="side-brand"><div className="brand small">SS</div><span>Sarı Araba<br /><small>Yönetim</small></span></div>
        <nav className="side-nav">
          {NAV.map((n) => (
            <div key={n.to}>
              {n.group ? <div className="side-group">{n.group}</div> : null}
              <NavLink to={n.to} end={n.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
                <span className="nav-icon">{n.icon}</span>{n.label}
              </NavLink>
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <div className="side-user"><strong>{me?.displayName ?? 'Admin'}</strong><span>admin</span></div>
          <button className="btn ghost sm" onClick={() => signOut()}>Çıkış</button>
        </div>
      </aside>

      <div className="main">
        <header className="pagebar"><h1>{TITLES[pathname] ?? 'Admin'}</h1></header>
        <div className="page"><Outlet /></div>
      </div>
    </div>
  );
}
