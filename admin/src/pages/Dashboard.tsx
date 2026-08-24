import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Genel bakış: özet istatistikler + birincil iş akışı kısayolları.
export function Dashboard() {
  const overview = useQuery(api.adminPanel.overview, {});
  const replenish = useQuery(api.systemReplenishment.status, {});

  return (
    <>
      {overview && overview !== null ? (
        <div className="stats">
          <Stat label="Oyuncu" value={fmt(overview.players.total)} sub={`${overview.players.newToday} bugün`} icon="👤" />
          <Stat label="Aktif İlan" value={fmt(overview.market.activeListings)} sub={`${overview.market.systemListings} sistem`} icon="📋" />
          <Stat label="Araç" value={fmt(overview.market.vehicles)} sub={`${overview.market.playerOwnedVehicles} oyuncuda`} icon="🏎️" />
          <Stat label="24s İşlem" value={fmt(overview.activity.transactions24h)} sub={`${fmt(overview.activity.volume24h)} ₺`} icon="💸" />
          <Stat label="Açık Şikâyet" value={fmt(overview.activity.openReports)} sub="moderasyon" accent={overview.activity.openReports > 0} icon="⚠️" />
        </div>
      ) : <p className="muted">Yükleniyor…</p>}

      <h2 className="section-h">Hızlı İşlem</h2>
      <div className="card" style={{ marginBottom: 16 }}>
        <strong>Otomatik pazar ikmali</strong>
        <p className="muted">
          {replenish
            ? `${replenish.status === 'running' ? 'Çalışıyor' : 'Hazır'} · toplam ${replenish.totalReplacements} değişim · son tur ${replenish.processed} slot · ${replenish.errors} hata`
            : 'Henüz ikmal taraması çalışmadı.'}
        </p>
        {replenish?.lastError ? <p className="error">Son hata: {replenish.lastError}</p> : null}
      </div>
      <div className="quick">
        <Link to="/models/new" className="quick-card">
          <span className="quick-step">ADIM 1</span>
          <strong>Marka / Model & 3D Ekle</strong>
          <span className="muted">Kataloğa marka, model ve 3D modelini ekle.</span>
        </Link>
        <Link to="/listings/new" className="quick-card accent">
          <span className="quick-step">ADIM 2</span>
          <strong>İlan Oluştur</strong>
          <span className="muted">Katalog modelinden araç üret; hasar/boyayı diyagramdan seç.</span>
        </Link>
      </div>
    </>
  );
}

function Stat({ label, value, sub, accent, icon }: { label: string; value: string; sub: string; accent?: boolean, icon?: string }) {
  return (
    <div className={'stat' + (accent ? ' stat-accent' : '')}>
      <span className="stat-label">{label} {icon && <span className="stat-icon">{icon}</span>}</span>
      <strong className="stat-value">{value}</strong>
      <span className="muted">{sub}</span>
    </div>
  );
}
