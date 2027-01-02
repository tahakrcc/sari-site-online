import { Suspense, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from 'convex/react';
import { currentUser, useAuthActions } from './demoSession';

import { api } from '../convex/_generated/api';
import { Icon, type IconName } from './components/Icon';

type NavItem = { to: string; label: string; shortLabel?: string; icon: IconName; description: string; end?: boolean };
type NavGroup = { label: string; items: NavItem[] };

export const NAV_GROUPS: NavGroup[] = [
  { label: 'Genel', items: [
    { to: '/', label: 'Kontrol Merkezi', shortLabel: 'Panel', icon: 'home', description: 'Örnek oyun verileri', end: true },
  ] },
  { label: 'Oyun Yönetimi', items: [
    { to: '/brokerage', label: 'Simsarlık', icon: 'car', description: 'İçerik, denge ve güvenli önizleme' },
    { to: '/players', label: 'Oyuncular', icon: 'users', description: 'Hesap durumu ve seviye' },
    { to: '/store-purchases', label: 'Mağaza Satın Alımları', shortLabel: 'Mağaza', icon: 'store', description: 'App Store ve Play Store' },
    { to: '/transactions', label: 'Araç İşlemleri', icon: 'receipt', description: 'Alış ve satış kayıtları' },
    { to: '/models/new', label: 'Araç Kataloğu & 3D', shortLabel: 'Katalog', icon: 'car', description: 'Marka, model ve medya' },
    { to: '/tk-chests', label: 'TK Sandık ve Garajlar', shortLabel: 'Sandık / Garaj', icon: 'sparkles', description: 'Fiyat, araç ve olasılık yönetimi' },
    { to: '/tk-collectibles', label: 'TK Koleksiyon Araçları', shortLabel: 'Koleksiyon', icon: 'sparkles', description: 'Katalog modelinden numaralı seri oluştur' },
    { to: '/battle-pass', label: 'Battle Pass', shortLabel: 'BP', icon: 'sparkles', description: 'Sezon ve ödül yönetimi' },
    { to: '/listings/new', label: 'Araç / İlan Oluştur', icon: 'plus', description: 'Tekil ve koleksiyonluk araç' },
    { to: '/listings/generate', label: 'Toplu Üretim', icon: 'sparkles', description: 'Model bazlı pazar üretimi' },
    { to: '/listings/emergency', label: 'Acil Satılık', icon: 'bolt', description: 'Manuel ve otomatik ilanlar' },
    { to: '/system-buyer', label: 'Sistem Alıcısı', icon: 'car', description: 'Otomatik alım, piyasa ilanları ve karar kayıtları' },
    { to: '/system-seller', label: 'Sistem Satıcısı', icon: 'car', description: 'Teklif, takas, mesaj ve ekspertiz yönetimi' },
    { to: '/auctions', label: 'Açık Artırmalar', icon: 'car', description: 'Manuel ve otomatik etkinlikler' },
  ] },
  { label: 'Topluluk', items: [
    { to: '/support', label: 'Destek Talepleri', shortLabel: 'Destek', icon: 'support', description: 'Talep durumu ve hesaplar' },
    { to: '/feedback', label: 'Geri Bildirimler', icon: 'support', description: 'Puanlar, öneriler ve hatalar' },
    { to: '/moderation', label: 'Moderasyon', icon: 'shield', description: 'Şikâyet ve kaldırma' },
    { to: '/announcements', label: 'Duyuru & Anket', icon: 'megaphone', description: 'Oyun içi içerik' },
    { to: '/broadcast', label: 'Toplu Bildirim', icon: 'send', description: 'Mesaj ve ödül gönder' },
  ] },
  { label: 'Sistem', items: [
    { to: '/release-features', label: 'Özellikleri Aç/Kapat', icon: 'sparkles', description: 'Mobil özellikler' },
    { to: '/mobile-release', label: 'Mobil Sürüm', icon: 'store', description: 'iOS ve Android güncelleme eşiği' },
    { to: '/health', label: 'Operasyon Sağlığı', shortLabel: 'Sağlık', icon: 'activity', description: 'Hata ve servis durumu' },
    { to: '/audit', label: 'Denetim Günlüğü', icon: 'history', description: 'Yönetici hareketleri' },
  ] },
];

const ALL_NAV = NAV_GROUPS.flatMap((group) => group.items);

export function canVisit(path: string, rights: string[]) {
  if (path === '/') return true;
  if (path === '/support') return rights.includes('support');
  if (path === '/players' || path.startsWith('/players/')) return rights.includes('players.read');
  if (path === '/audit') return rights.includes('audit');
  if (path === '/brokerage') return rights.includes('campaigns');
  if (path === '/moderation') return rights.includes('players.write');
  return rights.includes('market');
}

function pageInfo(pathname: string) {
  if (pathname.startsWith('/players/')) return { label: 'Oyuncu Detayı', description: 'Hesap durumu ve seviye' };
  const item = ALL_NAV.find((entry) => entry.end ? pathname === entry.to : pathname.startsWith(entry.to));
  return item ?? { label: 'Yönetim', description: 'Sarı Araba yönetim paneli' };
}

export function Layout() {
  const me = currentUser();
  const rights = me?.permissions ?? [];
  const visible = ALL_NAV.filter(item => canVisit(item.to,rights));
  const access = useQuery(api.adminAccess.status, {});
  const { signOut } = useAuthActions();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => { setMenuOpen(false); setSearchOpen(false); setSearch(''); }, [pathname]);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') { event.preventDefault(); setSearchOpen((value) => !value); }
      if (event.key === 'Escape') { setMenuOpen(false); setSearchOpen(false); }
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, []);

  const current = pageInfo(pathname);
  const matches = (() => {
    const term = search.trim().toLocaleLowerCase('tr-TR');
    return term ? visible.filter((item) => `${item.label} ${item.description}`.toLocaleLowerCase('tr-TR').includes(term)) : visible;
  })();

  return (
    <div className="admin-shell">
      <a className="skip-link" href="#main-content">İçeriğe geç</a>
      <button className={'sidebar-backdrop' + (menuOpen ? ' open' : '')} aria-label="Menüyü kapat" onClick={() => setMenuOpen(false)} />
      <aside className={'sidebar' + (menuOpen ? ' open' : '')}>
        <div className="side-brand">
          <img src="/assets/logo.png" alt="" />
          <div><strong>Sarı Araba</strong><span>Yönetim Merkezi</span></div>
          <button className="icon-button mobile-only" aria-label="Menüyü kapat" onClick={() => setMenuOpen(false)}><Icon name="close" /></button>
        </div>
        <nav className="side-nav" aria-label="Yönetim menüsü">
          {NAV_GROUPS.filter(group => group.items.some(item => visible.includes(item))).map((group) => <div className="nav-group" key={group.label}>
            <div className="side-group">{group.label}</div>
            {group.items.filter(item => visible.includes(item)).map((item) => <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}>
              <span className="nav-icon"><Icon name={item.icon} /></span>
              <span className="nav-copy"><strong>{item.label}</strong><small>{item.description}</small></span>
              <Icon className="nav-arrow" name="chevron" size={15} />
            </NavLink>)}
          </div>)}
        </nav>
        <div className="side-foot">
          <div className="side-user"><span className="avatar-mini">{(me?.name ?? 'A').slice(0, 1).toLocaleUpperCase('tr-TR')}</span><div><strong>{me?.name ?? 'Admin'}</strong><span>{me?.role} · <SessionCountdown expiresAt={access?.verifiedUntil} /></span></div></div>
          <button className="icon-button" aria-label="Çıkış yap" title="Çıkış yap" onClick={() => void signOut()}><Icon name="logout" /></button>
        </div>
      </aside>

      <main className="main" id="main-content">
        <header className="pagebar">
          <button className="icon-button mobile-only" aria-label="Menüyü aç" onClick={() => setMenuOpen(true)}><Icon name="menu" /></button>
          <div className="page-heading"><span className="eyebrow">SARI ARABA · ÖDEV PANELİ</span><h1>{current.label}</h1><p>{current.description}</p></div>
          <div className="pagebar-actions">
            <button className="search-trigger" onClick={() => setSearchOpen(true)}><Icon name="search" /><span>Menüde ara</span><kbd>⌘ K</kbd></button>
            <div className="live-pill"><i />Ödev ortamı</div>
          </div>
        </header>
        <div className="page"><Suspense fallback={<div className="empty-state" role="status">Ekran yükleniyor…</div>}>{!canVisit(pathname,rights) ? <section className="card section-card"><h2>Erişim reddedildi</h2><NavLink to="/">Kontrol merkezine dön</NavLink></section> : ['/', '/brokerage', '/players', '/audit', '/support', '/transactions', '/feedback', '/moderation', '/store-purchases'].includes(pathname) || pathname.startsWith('/players/')
          ? <Outlet />
          : <section className="card empty-state"><h2>{current.label}</h2><p>Bu ekran için henüz örnek veri hazırlanmamış.</p><NavLink className="btn primary" to="/brokerage">Simsarlık yönetimini aç</NavLink></section>}</Suspense></div>
      </main>

      <nav className="mobile-dock" aria-label="Hızlı menü">
        {['/', '/players', '/models/new', '/support'].filter(to => canVisit(to, rights)).map((to) => {
          const item = ALL_NAV.find((entry) => entry.to === to)!;
          return <NavLink key={to} to={to} end={item.end} className={({ isActive }) => isActive ? 'active' : ''}><Icon name={item.icon} /><span>{item.shortLabel ?? item.label}</span></NavLink>;
        })}
        <button onClick={() => setMenuOpen(true)}><Icon name="menu" /><span>Tümü</span></button>
      </nav>

      {searchOpen ? <div className="command-layer" role="dialog" aria-modal="true" aria-label="Menüde ara" onMouseDown={(event) => { if (event.currentTarget === event.target) setSearchOpen(false); }}>
        <div className="command-panel">
          <div className="command-search"><Icon name="search" /><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Oyuncular, katalog, işlemler…" /><button className="icon-button" aria-label="Kapat" onClick={() => setSearchOpen(false)}><Icon name="close" /></button></div>
          <div className="command-results">{matches.length ? matches.map((item) => <button key={item.to} onClick={() => navigate(item.to)}><span className="nav-icon"><Icon name={item.icon} /></span><span><strong>{item.label}</strong><small>{item.description}</small></span><Icon name="chevron" /></button>) : <p>Sonuç bulunamadı.</p>}</div>
        </div>
      </div> : null}
    </div>
  );
}

// The ticking label owns its state; navigation and route contents do not tick.
function SessionCountdown({ expiresAt }: { expiresAt?: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const remaining = Math.max(0, Math.ceil(((expiresAt ?? now) - now) / 1000));
  return <>{String(Math.floor(remaining / 60)).padStart(2, '0')}:{String(remaining % 60).padStart(2, '0')}</>;
}
