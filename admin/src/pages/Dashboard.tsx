import { useQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';
import { Icon, type IconName } from '../components/Icon';
import { useMinuteRefreshKey } from '../lib/useMinuteRefreshKey';

const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

export function Dashboard() {
  const refreshKey = useMinuteRefreshKey();
  const overview = useQuery(api.adminPanel.overview, { refreshKey });
  const replenish = useQuery(api.systemReplenishment.status, {});
  const health = useQuery(api.operationalEvents.health, { refreshKey });

  if (overview === undefined) return <DashboardSkeleton />;
  if (overview === null) return <div className="empty-state"><Icon name="shield" size={28} /><h2>Bu ekran için yetkin yok</h2></div>;

  // Canlı backend yeni mağaza özet alanları yayınlanmadan önce de panel çökmesin.
  const compatibleOverview = overview as typeof overview & {
    store?: { purchases24h: number; coins24h: number; refunds24h: number; finalizationFailed: number };
    market: typeof overview.market & { playerOwnedVehicles?: number };
  };
  const store = compatibleOverview.store ?? { purchases24h: 0, coins24h: 0, refunds24h: 0, finalizationFailed: 0 };
  const playerOwnedVehicles = compatibleOverview.market.playerOwnedVehicles ?? 0;
  const systemHealthy = (health?.incidents.open.count ?? 0) === 0 && (health?.storeFinalization.failed.count ?? 0) === 0 && (replenish?.errors ?? 0) === 0;
  return <div className="dashboard-stack">
    <section className="hero-panel">
      <div><span className="eyebrow">BUGÜNÜN ÖZETİ</span><h2>Oyun kontrol altında.</h2><p>Oyuncu, pazar, mağaza ve sistem hareketleri tek ekranda.</p></div>
      <div className={'system-score ' + (systemHealthy ? 'healthy' : 'warning')}><Icon name={systemHealthy ? 'check' : 'alert'} /><div><strong>{systemHealthy ? 'Her şey yolunda' : 'İncelenecek kayıt var'}</strong><span>{systemHealthy ? 'Aktif kritik olay bulunmuyor' : 'Sistem sağlığı ekranını kontrol et'}</span></div></div>
    </section>

    <section className="metric-grid" aria-label="Temel göstergeler">
      <Metric icon="users" label="Toplam oyuncu" value={fmt(overview.players.total)} detail={`Bugün +${overview.players.newToday}`} tone="blue" />
      <Metric icon="car" label="Aktif ilan" value={fmt(overview.market.activeListings)} detail={`${fmt(overview.market.systemListings)} sistem ilanı`} tone="yellow" />
      <Metric icon="receipt" label="24 saatlik işlem" value={fmt(overview.activity.transactions24h)} detail={`${fmt(overview.activity.volume24h)} ₺ hacim`} tone="green" />
      <Metric icon="store" label="Mağaza alımı" value={fmt(store.purchases24h)} detail={`${fmt(store.coins24h)} oyun parası`} tone="purple" />
      <Metric icon="shield" label="Açık şikâyet" value={fmt(overview.activity.openReports)} detail="Moderasyon bekliyor" tone={overview.activity.openReports ? 'red' : 'neutral'} />
      <Metric icon="garage" label="Toplam araç" value={fmt(overview.market.vehicles)} detail={`${fmt(playerOwnedVehicles)} oyuncularda`} tone="neutral" />
    </section>

    <div className="dashboard-columns">
      <section className="card section-card">
        <div className="section-title"><div><span className="eyebrow">HIZLI BAŞLAT</span><h2>Sık kullanılan işlemler</h2></div></div>
        <div className="action-grid">
          <QuickAction to="/players" icon="users" title="Oyuncu bul" text="Hesap, garaj ve geçmişi aç" />
          <QuickAction to="/models/new" icon="car" title="Model ekle" text="3D model ve fotoğraf yükle" />
          <QuickAction to="/listings/new" icon="plus" title="Koleksiyonluk üret" text="Tek araç veya sınırlı seri oluştur" />
          <QuickAction to="/listings/generate" icon="sparkles" title="Pazarı doldur" text="Marka ve model bazlı toplu üret" />
          <QuickAction to="/announcements" icon="megaphone" title="Duyuru yayınla" text="Duyuru veya anket oluştur" />
          <QuickAction to="/support" icon="support" title="Desteğe bak" text="Oyuncu taleplerini yanıtla" />
        </div>
      </section>

      <section className="card section-card ops-card">
        <div className="section-title"><div><span className="eyebrow">CANLI DURUM</span><h2>Sistemler</h2></div><Link to="/health">Tümünü aç</Link></div>
        <StatusRow label="Otomatik pazar ikmali" status={replenish?.status === 'running' ? 'Çalışıyor' : 'Hazır'} ok={(replenish?.errors ?? 0) === 0} detail={`${replenish?.totalReplacements ?? 0} toplam yenileme`} />
        <StatusRow label="Mağaza doğrulama" status={store.finalizationFailed ? `${store.finalizationFailed} hata` : 'Normal'} ok={!store.finalizationFailed} detail={`${store.refunds24h} iade / 24 saat`} />
        <StatusRow label="İstemci olayları" status={health?.incidents.open.count ? `${health.incidents.open.count}${health.incidents.open.truncated ? '+' : ''} açık` : 'Temiz'} ok={!health?.incidents.open.count} detail="Uygulama hata kayıtları" />
        <StatusRow label="Bildirim servisi" status={health?.push.failures.count ? `${health.push.failures.count}${health.push.failures.truncated ? '+' : ''} hata` : 'Normal'} ok={!health?.push.failures.count} detail="Son 24 saat" />
      </section>
    </div>

    <section className="card economy-card">
      <div className="section-title"><div><span className="eyebrow">OYUN EKONOMİSİ</span><h2>Genel görünüm</h2></div><Link to="/transactions">İşlemleri incele</Link></div>
      <div className="economy-grid">
        <div><span>Toplam para arzı</span><strong>{fmt(overview.economy.moneySupply)} ₺</strong></div>
        <div><span>Ortalama bakiye</span><strong>{fmt(overview.economy.averageBalance)} ₺</strong></div>
        <div><span>Toplam araç işlemi</span><strong>{fmt(overview.activity.transactionsTotal)}</strong></div>
        <div><span>Aktif galeriler</span><strong>{fmt(overview.players.galleries)}</strong></div>
      </div>
      <div className="rich-list"><h3>En yüksek bakiyeler</h3>{overview.economy.richest.map((player, index) => <Link to={`/players/${player.id}`} key={player.id}><span className="rank">{index + 1}</span><span>{player.name}</span><strong>{fmt(player.balance)} ₺</strong></Link>)}</div>
      {overview.players.total >= overview.scanLimit ? <p className="hint">Büyük tablolar için gösterge sayıları güvenli tarama sınırına kadar hesaplanmıştır.</p> : null}
    </section>
  </div>;
}

function Metric({ icon, label, value, detail, tone }: { icon: IconName; label: string; value: string; detail: string; tone: string }) {
  return <article className={`metric-card tone-${tone}`}><div className="metric-icon"><Icon name={icon} /></div><div><span>{label}</span><strong>{value}</strong><small>{detail}</small></div></article>;
}

function QuickAction({ to, icon, title, text }: { to: string; icon: IconName; title: string; text: string }) {
  return <Link className="action-card" to={to}><span><Icon name={icon} /></span><div><strong>{title}</strong><small>{text}</small></div><Icon className="action-chevron" name="chevron" /></Link>;
}

function StatusRow({ label, status, detail, ok }: { label: string; status: string; detail: string; ok: boolean }) {
  return <div className="status-row"><i className={ok ? 'ok-dot' : 'warn-dot'} /><div><strong>{label}</strong><small>{detail}</small></div><span className={ok ? 'status-ok' : 'status-warning'}>{status}</span></div>;
}

function DashboardSkeleton() {
  return <div className="dashboard-stack"><div className="skeleton hero-panel" /><div className="metric-grid">{Array.from({ length: 6 }, (_, index) => <div className="skeleton metric-card" key={index} />)}</div></div>;
}
