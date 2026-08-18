import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

// Genel bakış: özet istatistikler + birincil iş akışı kısayolları.
export function Dashboard() {
  const overview = useQuery(api.adminPanel.overview);

  return (
    <>
      {overview && overview !== null ? (
        <div className="stats">
          <Stat label="Oyuncu" value={fmt(overview.players.total)} sub={`${overview.players.newToday} bugün`} />
          <Stat label="Aktif ilan" value={fmt(overview.market.activeListings)} sub={`${overview.market.systemListings} sistem`} />
          <Stat label="Araç" value={fmt(overview.market.vehicles)} sub={`${overview.market.playerOwnedVehicles} oyuncuda`} />
          <Stat label="24s işlem" value={fmt(overview.activity.transactions24h)} sub={`${fmt(overview.activity.volume24h)} ₺`} />
          <Stat label="Açık şikâyet" value={fmt(overview.activity.openReports)} sub="moderasyon" accent={overview.activity.openReports > 0} />
          <Stat label="Açık artırma" value={fmt(overview.market.activeAuctions)} sub="aktif" />
        </div>
      ) : <p className="muted">Yükleniyor…</p>}

      <h2 className="section-h">Hızlı işlem</h2>
      <div className="quick">
        <Link to="/models/new" className="quick-card">
          <span className="quick-step">Adım 1</span>
          <strong>Marka / Model & 3D Ekle</strong>
          <span className="muted">Kataloğa marka, model ve 3D modelini ekle.</span>
        </Link>
        <Link to="/listings/new" className="quick-card accent">
          <span className="quick-step">Adım 2</span>
          <strong>İlan Oluştur</strong>
          <span className="muted">Katalog modelinden araç üret; hasar/boyayı diyagramdan seç.</span>
        </Link>
      </div>
    </>
  );
}

function Stat({ label, value, sub, accent }: { label: string; value: string; sub: string; accent?: boolean }) {
  return (
    <div className={'stat' + (accent ? ' stat-accent' : '')}>
      <span className="stat-label">{label}</span>
      <strong className="stat-value">{value}</strong>
      <span className="muted">{sub}</span>
    </div>
  );
}
