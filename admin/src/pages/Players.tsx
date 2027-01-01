import { supports } from '../../shared/serverCapabilities';
import { onlinePlayerLabel } from '../../shared/gamePresence';
import { Moderation } from './Moderation';
import { Support } from './Support';
import { useSearchTerm } from '../lib/useFillPage';
import { useEffect, useMemo, useState } from 'react';
import { useConvexConnectionState, useAction, useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import type { Id } from '../../convex/_generated/dataModel';

import { api } from '../../convex/_generated/api';
import { Icon } from '../components/Icon';

const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);
type DetailTab = 'overview' | 'garage' | 'trades' | 'store' | 'audit' | 'support' | 'moderation';

export function Players() {
  const { playerId } = useParams();
  return playerId ? <PlayerDetail playerId={playerId as Id<'players'>} /> : <PlayerList />;
}

function OnlinePlayers() {
  const server = useQuery(api.releaseFeatures.publicState, {});
  const { isWebSocketConnected } = useConvexConnectionState();
  const enabled = supports(server, 'gamePresence');
  const online = useQuery(api.presence.onlineGameCount, enabled ? {} : 'skip');
  if (!enabled) return null;
  return <span className="count-pill" style={{ color: online && isWebSocketConnected ? 'var(--green)' : 'var(--muted)' }}>
    {!isWebSocketConnected ? 'Bağlantı bekleniyor' : online ? `● ${onlinePlayerLabel(online)}` : 'Çevrimiçi oyuncular sayılıyor…'}
  </span>;
}

function PlayerList() {
  const [search, setSearch] = useState('');
  const term = useSearchTerm(search);
  const page = usePaginatedQuery(api.adminPanel.playersPaged, { search: term || undefined }, { initialNumItems: 50 });
  const list = page.results;

  return <section className="card section-card">
    <div className="section-title"><div><span className="eyebrow">OYUNCU YÖNETİMİ</span><h2>Tüm oyuncular</h2><p>Bir oyuncuyu açarak hesabını, araçlarını ve bütün geçmişini yönet.</p></div><div className="actions"><OnlinePlayers /><span className="count-pill">{list.length} kayıt yüklendi</span></div></div>
    <div className="filterbar"><div className="search-box grow"><Icon name="search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Ad, kullanıcı adı, şehir veya galeri ara" /></div></div>
    {term !== search.trim() || page.status === 'LoadingFirstPage' ? <div className="empty-state"><span className="spinner" />Oyuncular yükleniyor…</div> : list.length === 0 && page.status === 'Exhausted' ? <div className="empty-state"><Icon name="users" /><h3>Oyuncu bulunamadı</h3><p>Arama ifadesini değiştir.</p></div> : list.length > 0 ? <div className="table-wrap"><table className="tbl player-table"><thead><tr><th>Oyuncu</th><th>Durum</th><th>Şehir / galeri</th><th>Bakiye</th><th>Seviye</th><th>İşlem</th><th /></tr></thead><tbody>{list.map((player) => {
      const banned = Boolean(player.banPermanent || (player.bannedUntil ?? 0) > Date.now());
      return <tr key={player.id}>
        <td><div className="player-cell"><span className="avatar-mini">{player.displayName.slice(0, 1).toLocaleUpperCase('tr-TR')}</span><div><Link to={`/players/${player.id}`}>{player.displayName}</Link><small>@{player.username} · {new Date(player.createdAt).toLocaleDateString('tr-TR')}</small></div></div></td>
        <td><span className={`status-badge ${banned ? 'failed' : player.role !== 'player' ? 'admin' : 'active'}`}>{banned ? 'Uzaklaştırıldı' : player.role === 'player' ? 'Hesap açık' : player.role}</span></td>
        <td><strong>{player.city}</strong><small>{player.galleryName ?? 'Galeri yok'}</small></td>
        <td><strong>{fmt(player.balance)} ₺</strong></td><td><strong>{player.level}</strong><small>{player.levelTitle}</small></td>
        <td><strong>{player.purchaseCount} alış · {player.saleCount} satış</strong></td>
        <td><Link className="row-action" to={`/players/${player.id}`} aria-label={`${player.displayName} hesabını aç`}><Icon name="chevron" /></Link></td>
      </tr>;
    })}</tbody></table></div> : null}
    {page.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => page.loadMore(50)}>Daha fazla oyuncu yükle</button> : null}
    {page.status === 'LoadingMore' ? <div className="empty-state"><span className="spinner" />Daha fazla oyuncu yükleniyor…</div> : null}
  </section>;
}

function PlayerDetail({ playerId }: { playerId: Id<'players'> }) {
  const navigate = useNavigate();
  const me = useQuery(api.players.me);
  const detail = useQuery(api.adminPanel.playerDetail, { playerId });
  const resources = useQuery(api.adminOperations.playerResources, { playerId });
  const garage = usePaginatedQuery(api.adminOperations.playerGaragePaged, { playerId }, { initialNumItems: 30 });
  const purchases = usePaginatedQuery(api.adminOperations.transactionsPaged, { buyerId: playerId }, { initialNumItems: 30 });
  const sales = usePaginatedQuery(api.adminOperations.transactionsPaged, { sellerId: playerId }, { initialNumItems: 30 });
  const storePage = usePaginatedQuery(api.adminOperations.storePurchasesPaged, { playerId }, { initialNumItems: 30 });
  const auditPage = usePaginatedQuery(api.adminOperations.adminActionsPaged, { targetPlayerId: playerId }, { initialNumItems: 30 });
  const catalog = useQuery(api.adminOperations.catalogOptions, {});
  const grantCash = useMutation(api.adminPanel.grantCash);
  const grantResource = useMutation(api.adminOperations.grantPlayerResource);
  const sendPlayerNotification = useMutation(api.adminOperations.sendPlayerNotification);
  const grantXp = useMutation(api.adminPanel.grantXp);
  const setLevel = useMutation(api.adminPanel.setLevel);
  const deletePlayer = useMutation(api.adminPanel.deletePlayer);
  const banPlayer = useMutation(api.adminPanel.banPlayer);
  const unbanPlayer = useMutation(api.adminPanel.unbanPlayer);
  const setRole = useAction(api.adminAccess.setRole);
  const addVehicle = useMutation(api.adminOperations.addVehicleToGarage);
  const archiveVehicle = useMutation(api.adminOperations.archiveGarageVehicle);

  const [tab, setTab] = useState<DetailTab>('overview');
  const [cash, setCash] = useState('');
  const [tkTokens, setTkTokens] = useState('');
  const [seals, setSeals] = useState('');
  const [promotionTokens, setPromotionTokens] = useState('');
  const [xp, setXp] = useState('');
  const [level, setLevelValue] = useState('');
  const [reason, setReason] = useState('');
  const [resourceReason, setResourceReason] = useState('');
  const [notificationTitle, setNotificationTitle] = useState('');
  const [notificationBody, setNotificationBody] = useState('');
  const [archiveReason, setArchiveReason] = useState('');
  const [banHours, setBanHours] = useState('24');
  const [catalogId, setCatalogId] = useState<Id<'vehicleCatalog'> | ''>('');
  const [vehicleForm, setVehicleForm] = useState({ year: String(new Date().getFullYear()), mileage: '0', trim: 'Standart', color: 'black', colorName: 'Siyah' });
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string }>();
  const [busy, setBusy] = useState('');

  useEffect(() => {
    setCash(''); setTkTokens(''); setSeals(''); setPromotionTokens('');
    setXp(''); setLevelValue(''); setReason(''); setResourceReason(''); setArchiveReason('');
    setNotificationTitle(''); setNotificationBody(''); setMessage(undefined);
  }, [playerId]);

  const trades = useMemo(() => [...purchases.results.map((item) => ({ ...item, side: 'Alış' })), ...sales.results.map((item) => ({ ...item, side: 'Satış' }))].sort((a, b) => b.completedAt - a.completedAt), [purchases.results, sales.results]);
  const selectedCatalog = catalog?.find((item) => item.id === catalogId);
  const banned = Boolean(detail?.account && (detail.account.banPermanent || (detail.account.bannedUntil ?? 0) > Date.now()));

  const run = async (key: string, action: () => Promise<unknown>, success: string) => {
    setBusy(key); setMessage(undefined);
    try { await action(); setMessage({ kind: 'ok', text: success }); }
    catch (error) { setMessage({ kind: 'error', text: error instanceof Error ? error.message : 'İşlem tamamlanamadı.' }); }
    finally { setBusy(''); }
  };

  if (detail === undefined) return <div className="empty-state"><span className="spinner" />Oyuncu bilgileri yükleniyor…</div>;
  if (!detail) return <div className="empty-state"><Icon name="users" size={28} /><h2>Oyuncu bulunamadı</h2><button className="btn" onClick={() => navigate('/players')}>Oyunculara dön</button></div>;

  // Yeni detay sekmeleri canlı backend'e çıkmadan önce eski yanıtla da ekran açılsın.
  const storePurchases = storePage.results;
  const adminHistory = auditPage.results;
  const account = detail.account;
  return <div className="player-detail">
    <button className="back-link" onClick={() => navigate('/players')}><span>‹</span> Oyunculara dön</button>
    <section className="player-hero card">
      <div className="player-identity"><span className="avatar-large">{account.displayName.slice(0, 1).toLocaleUpperCase('tr-TR')}</span><div><div className="title-line"><h2>{account.displayName}</h2><span className={`status-badge ${banned ? 'failed' : 'active'}`}>{banned ? 'Uzaklaştırıldı' : 'Aktif hesap'}</span>{account.role !== 'player' ? <span className="status-badge admin">{account.role}</span> : null}</div><p>@{account.username} · {account.city} · {detail.gallery?.name ?? 'Galeri yok'}</p><small>Katılım: {new Date(account.createdAt).toLocaleString('tr-TR')} · Dil: {account.locale.toUpperCase()}</small></div></div>
      <div className="player-balance"><span>Güncel bakiye</span><strong>{fmt(detail.wallet.balance)} ₺</strong><small>Seviye {detail.progress.level} · {detail.progress.levelTitle}</small></div>
    </section>

    {message ? <div className={`notice ${message.kind}`} role="status"><Icon name={message.kind === 'ok' ? 'check' : 'alert'} />{message.text}</div> : null}

    <div className="detail-tabs" role="tablist">
      <Tab active={tab === 'overview'} onClick={() => setTab('overview')} label="Genel & Yönetim" />
      <Tab active={tab === 'garage'} onClick={() => setTab('garage')} label={`Garaj (${garage.results.length}${garage.status === 'CanLoadMore' ? '+' : ''})`} />
      <Tab active={tab === 'trades'} onClick={() => setTab('trades')} label={`Araç işlemleri (${trades.length}${purchases.status === 'CanLoadMore' || sales.status === 'CanLoadMore' ? '+' : ''})`} />
      <Tab active={tab === 'store'} onClick={() => setTab('store')} label={`Mağaza (${storePurchases.length}${storePage.status === 'CanLoadMore' ? '+' : ''})`} />
      <Tab active={tab === 'support'} onClick={() => setTab('support')} label="Destek" />
      <Tab active={tab === 'moderation'} onClick={() => setTab('moderation')} label="Şikâyetler" />
      <Tab active={tab === 'audit'} onClick={() => setTab('audit')} label={`Admin geçmişi (${adminHistory.length}${auditPage.status === 'CanLoadMore' ? '+' : ''})`} />
    </div>

    {tab === 'overview' ? <div className="detail-grid">
      <div className="stack">
        <section className="card section-card"><div className="section-title"><div><span className="eyebrow">HESAP ÖZETİ</span><h2>Oyuncu istatistikleri</h2></div></div><div className="mini-metrics compact"><div><span>Alış</span><strong>{detail.stats.purchaseCount}</strong></div><div><span>Satış</span><strong>{detail.stats.saleCount}</strong></div><div><span>Toplam hacim</span><strong>{fmt(detail.stats.totalTradeVolume)} ₺</strong></div><div><span>Kâr / zarar</span><strong className={detail.stats.totalProfit < 0 ? 'text-danger' : ''}>{fmt(detail.stats.totalProfit)} ₺</strong></div><div><span>Takipçi</span><strong>{detail.stats.followerCount}</strong></div><div><span>İtibar</span><strong>{detail.stats.rating.toFixed(1)} / 5</strong></div></div></section>
        <section className="card section-card"><div className="section-title"><div><span className="eyebrow">HIZLI MÜDAHALE</span><h2>Bakiye ve ilerleme</h2><p>Yapılan her işlem denetim günlüğüne kaydedilir.</p></div></div><div className="control-grid"><label>Bakiye değişimi<input type="number" value={cash} onChange={(event) => setCash(event.target.value)} placeholder="Örn. 50000 veya -50000" /></label><button className="btn" disabled={!Number(cash) || Boolean(busy)} onClick={() => run('cash', () => grantCash({ playerId, amount: Number(cash), note: reason.trim() || undefined }), 'Bakiye güncellendi.')}>{busy === 'cash' ? 'İşleniyor…' : 'Bakiyeyi uygula'}</button><label>XP ekle<input type="number" min="1" value={xp} onChange={(event) => setXp(event.target.value)} placeholder="Örn. 250" /></label><button className="btn" disabled={Number(xp) <= 0 || Boolean(busy)} onClick={() => run('xp', () => grantXp({ playerId, amount: Number(xp), note: reason.trim() || undefined }), 'XP eklendi.')}>{busy === 'xp' ? 'İşleniyor…' : 'XP ekle'}</button><label>Seviyeyi ayarla<input type="number" min="1" value={level} onChange={(event) => setLevelValue(event.target.value)} placeholder="Yeni seviye" /></label><button className="btn" disabled={Number(level) <= 0 || Boolean(busy)} onClick={() => run('level', () => setLevel({ playerId, level: Number(level), note: reason.trim() || undefined }), 'Seviye güncellendi.')}>{busy === 'level' ? 'İşleniyor…' : 'Seviyeyi ayarla'}</button></div><label className="reason-field">İşlem notu<textarea value={reason} onChange={(event) => setReason(event.target.value)} maxLength={200} placeholder="Neden işlem yapıldığını yaz. Tehlikeli işlemlerde zorunludur." /></label></section>
        <section className="card section-card">
          <div className="section-title"><div><span className="eyebrow">OYUN HAKLARI</span><h2>Jeton ve mühür ekle</h2><p>Her ekleme oyuncuya bildirilir ve denetim günlüğüne kaydedilir.</p></div></div>
          <div className="mini-metrics compact"><div><span>TK Jetonu</span><strong>{fmt(resources?.tkTokens ?? 0)}</strong></div><div><span>Mühür</span><strong>{fmt(resources?.seals ?? 0)}</strong></div><div><span>Öne çıkarma jetonu</span><strong>{fmt(resources?.promotionTokens ?? 0)}</strong></div></div>
          <label className="reason-field">Ekleme nedeni (zorunlu, en az 3 karakter)<textarea value={resourceReason} onChange={(event) => setResourceReason(event.target.value)} maxLength={200} placeholder="Örn. Etkinlik ödülü" /></label>
          <div className="control-grid">
            <label>TK Jetonu<input type="number" min="1" max="100000" value={tkTokens} onChange={(event) => setTkTokens(event.target.value)} placeholder="Eklenecek miktar" /></label>
            <button className="btn" disabled={!Number.isSafeInteger(Number(tkTokens)) || Number(tkTokens) < 1 || Number(tkTokens) > 100000 || resourceReason.trim().length < 3 || Boolean(busy)} onClick={() => run('tk-token', async () => { await grantResource({ playerId, resource: 'tk_token', amount: Number(tkTokens), reason: resourceReason.trim() }); setTkTokens(''); }, 'TK Jetonu eklendi.')}>TK Jetonu ekle</button>
            <label>Mühür<input type="number" min="1" max="100" value={seals} onChange={(event) => setSeals(event.target.value)} placeholder="Eklenecek miktar" /></label>
            <button className="btn" disabled={!Number.isSafeInteger(Number(seals)) || Number(seals) < 1 || Number(seals) > 100 || resourceReason.trim().length < 3 || Boolean(busy)} onClick={() => run('seal', async () => { await grantResource({ playerId, resource: 'seal', amount: Number(seals), reason: resourceReason.trim() }); setSeals(''); }, 'Mühür eklendi.')}>Mühür ekle</button>
            <label>Öne çıkarma jetonu (3 saat)<input type="number" min="1" max="20" value={promotionTokens} onChange={(event) => setPromotionTokens(event.target.value)} placeholder="Eklenecek adet" /></label>
            <button className="btn" disabled={!Number.isSafeInteger(Number(promotionTokens)) || Number(promotionTokens) < 1 || Number(promotionTokens) > 20 || resourceReason.trim().length < 3 || Boolean(busy)} onClick={() => run('promotion-token', async () => { await grantResource({ playerId, resource: 'promotion_token', amount: Number(promotionTokens), reason: resourceReason.trim() }); setPromotionTokens(''); }, 'Öne çıkarma jetonu eklendi.')}>Öne çıkarma jetonu ekle</button>
          </div>
          <p className="hint">İşlem nedeni, ekleme alanının hemen üstündedir. Tek işlem sınırları: TK 100.000, mühür 100, öne çıkarma 20.</p>
        </section>
        <section className="card section-card">
          <div className="section-title"><div><span className="eyebrow">KİŞİYE ÖZEL</span><h2>Oyuncuya bildirim gönder</h2><p>Yalnızca bu oyuncunun bildirimlerinde görünür.</p></div></div>
          <label>Başlık<input value={notificationTitle} onChange={(event) => setNotificationTitle(event.target.value)} maxLength={80} placeholder="Bildirim başlığı" /></label>
          <label>Mesaj<textarea value={notificationBody} onChange={(event) => setNotificationBody(event.target.value)} maxLength={500} placeholder="Oyuncuya iletilecek mesaj" /></label>
          <button className="btn primary" disabled={notificationTitle.trim().length < 3 || notificationBody.trim().length < 3 || Boolean(busy)} onClick={() => {
            if (!window.confirm(`${account.displayName} adlı oyuncuya bu bildirim gönderilsin mi?`)) return;
            void run('notify', async () => {
              await sendPlayerNotification({ playerId, title: notificationTitle.trim(), message: notificationBody.trim() });
              setNotificationTitle(''); setNotificationBody('');
            }, 'Bildirim oyuncuya gönderildi.');
          }}>{busy === 'notify' ? 'Gönderiliyor…' : 'Bildirim gönder'}</button>
        </section>
      </div>
      <aside className="stack"><section className="card section-card"><div className="section-title"><div><span className="eyebrow">İLERLEME</span><h2>Seviye durumu</h2></div></div><div className="progress-head"><strong>Seviye {detail.progress.level}</strong><span>{fmt(detail.progress.xp)} / {fmt(detail.progress.nextLevelXp)} XP</span></div><div className="progress-track"><i style={{ width: `${Math.min(100, detail.progress.nextLevelXp ? detail.progress.xp / detail.progress.nextLevelXp * 100 : 100)}%` }} /></div><p className="hint">{detail.progress.achievements} başarım · en yüksek seviye {detail.progress.maxLevel}</p></section>
        <section className="card section-card danger-zone"><div className="section-title"><div><span className="eyebrow">HESAP GÜVENLİĞİ</span><h2>Yetki ve erişim</h2></div></div>{account.role === 'player' ? <><select value={banHours} onChange={(event) => setBanHours(event.target.value)} disabled={banned}><option value="1">1 saat</option><option value="24">24 saat</option><option value="168">7 gün</option><option value="720">30 gün</option><option value="0">Süresiz</option></select>{banned ? <button className="btn" disabled={Boolean(busy)} onClick={() => window.confirm('Uzaklaştırma kaldırılsın mı?') && void run('unban', () => unbanPlayer({ playerId }), 'Hesap hemen açıldı; uygun ilanlar arka planda geri yükleniyor.')}>Uzaklaştırmayı kaldır</button> : <button className="btn danger" disabled={reason.trim().length < 3 || Boolean(busy)} onClick={() => window.confirm(`${account.displayName} uzaklaştırılsın mı?`) && void run('ban', () => banPlayer({ playerId, durationHours: Number(banHours), reason: reason.trim() }), 'Oyuncunun erişimi kapatıldı; ilanlar arka planda askıya alınıyor.')}>Oyuncuyu uzaklaştır</button>}</> : null}{me?.role === 'owner' && account.role !== 'owner' ? <button className={account.role === 'admin' ? 'btn danger' : 'btn'} disabled={reason.trim().length < 3 || Boolean(busy)} onClick={() => { const role = account.role === 'admin' ? 'player' : 'admin'; if (window.confirm(`Hesap rolü ${role} olarak değiştirilsin mi?`)) void run('role', () => setRole({ playerId, role, reason: reason.trim() }), 'Hesap rolü güncellendi.'); }}>{account.role === 'admin' ? 'Admin yetkisini kaldır' : 'Admin yetkisi ver'}</button> : null}{me?.role === 'owner' && account.role === 'player' && account.id !== me.id ? <button className="btn danger subtle-danger" disabled={reason.trim().length < 3 || Boolean(busy)} onClick={() => window.confirm('Bu hesap kalıcı olarak silinecek. Devam edilsin mi?') && void run('delete', () => deletePlayer({ playerId, reason: reason.trim() }), 'Hesap kapatıldı; kalıcı silme işi arka planda sürüyor.')}>Hesabı kalıcı sil</button> : null}</section></aside>
    </div> : null}

    {tab === 'garage' ? <div className="detail-grid"><section className="card section-card"><div className="section-title"><div><span className="eyebrow">AKTİF ENVANTER</span><h2>Oyuncunun garajı</h2></div><span className="count-pill">{garage.results.length}{garage.status === 'CanLoadMore' ? '+' : ''} araç</span></div><label className="reason-field">Araç kaldırma nedeni<textarea value={archiveReason} onChange={(event) => setArchiveReason(event.target.value)} maxLength={200} placeholder="Oyuncunun bildiriminde görünecek · en az 3 karakter" /></label>{garage.results.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>Araç</th><th>Yıl / KM</th><th>Değer</th><th>Nadirlik</th><th /></tr></thead><tbody>{garage.results.map((vehicle) => <tr key={vehicle.id}><td><strong>{vehicle.brand} {vehicle.model}</strong><small>{vehicle.trim} · {vehicle.id}</small></td><td><strong>{vehicle.year}</strong><small>{fmt(vehicle.mileage)} km</small></td><td><strong>{fmt(vehicle.marketValue)} ₺</strong></td><td><span className="status-badge active">{vehicle.rarity}</span></td><td><button className="btn sm danger" disabled={archiveReason.trim().length < 3 || Boolean(busy)} onClick={() => window.confirm(`${vehicle.brand} ${vehicle.model} (${vehicle.id}) oyuncunun garajından kaldırılsın mı?\nNeden: ${archiveReason.trim()}`) && void run(`archive-${vehicle.id}`, async () => { await archiveVehicle({ playerId, vehicleGameId: vehicle.id, reason: archiveReason.trim(), idempotencyKey: crypto.randomUUID() }); setArchiveReason(''); }, 'Araç oyuncunun garajından kaldırıldı ve nedeni bildirimle gönderildi.')}>Garajdan kaldır</button></td></tr>)}</tbody></table></div> : <div className="empty-state"><Icon name="garage" /><h3>Garaj boş</h3></div>}{garage.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => garage.loadMore(30)}>Daha fazla araç yükle</button> : null}</section>
      <aside className="card section-card sticky-card"><div className="section-title"><div><span className="eyebrow">ARAÇ TANIMLA</span><h2>Garaja araç ekle</h2><p>Katalogdan seçilen araç sıfır bedelli admin işlemi olarak kaydedilir.</p></div></div><label>Katalog modeli<select value={catalogId} onChange={(event) => { const id = event.target.value as Id<'vehicleCatalog'> | ''; setCatalogId(id); const item = catalog?.find((entry) => entry.id === id); if (item?.years[0]) setVehicleForm((value) => ({ ...value, year: String(item.years[0]) })); }}><option value="">Model seç</option>{catalog?.map((item) => <option key={item.id} value={item.id}>{item.brand} {item.model}</option>)}</select></label><div className="row2"><label>Yıl<input type="number" value={vehicleForm.year} onChange={(event) => setVehicleForm({ ...vehicleForm, year: event.target.value })} /></label><label>Kilometre<input type="number" value={vehicleForm.mileage} onChange={(event) => setVehicleForm({ ...vehicleForm, mileage: event.target.value })} /></label></div><label>Paket<input value={vehicleForm.trim} onChange={(event) => setVehicleForm({ ...vehicleForm, trim: event.target.value })} /></label><div className="row2"><label>Renk kodu<input value={vehicleForm.color} onChange={(event) => setVehicleForm({ ...vehicleForm, color: event.target.value })} /></label><label>Renk adı<input value={vehicleForm.colorName} onChange={(event) => setVehicleForm({ ...vehicleForm, colorName: event.target.value })} /></label></div><label>İşlem nedeni<textarea value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Zorunlu · en az 3 karakter" /></label><button className="btn primary big" disabled={!selectedCatalog || reason.trim().length < 3 || Boolean(busy)} onClick={() => selectedCatalog && void run('add-vehicle', () => addVehicle({ playerId, catalogId: selectedCatalog.id, year: Number(vehicleForm.year), mileage: Number(vehicleForm.mileage), trim: vehicleForm.trim, color: vehicleForm.color, colorName: vehicleForm.colorName, reason: reason.trim(), idempotencyKey: crypto.randomUUID() }), 'Araç oyuncunun garajına eklendi.')}>{busy === 'add-vehicle' ? 'Ekleniyor…' : 'Aracı garaja ekle'}</button></aside></div> : null}

    {tab === 'trades' ? <HistoryTable trades={trades} onLoadMore={() => { if (purchases.status === 'CanLoadMore') purchases.loadMore(30); if (sales.status === 'CanLoadMore') sales.loadMore(30); }} canLoadMore={purchases.status === 'CanLoadMore' || sales.status === 'CanLoadMore'} /> : null}
    {tab === 'store' ? <StoreHistory purchases={storePurchases} canLoadMore={storePage.status === 'CanLoadMore'} onLoadMore={() => storePage.loadMore(30)} /> : null}
    {tab === 'support' && <Support playerId={playerId} />}
    {tab === 'moderation' && <Moderation key={playerId} playerId={playerId} />}
    {tab === 'audit' ? <AuditHistory actions={adminHistory} canLoadMore={auditPage.status === 'CanLoadMore'} onLoadMore={() => auditPage.loadMore(30)} /> : null}
  </div>;
}

function Tab({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) { return <button role="tab" aria-selected={active} className={active ? 'active' : ''} onClick={onClick}>{label}</button>; }

function HistoryTable({ trades, canLoadMore, onLoadMore }: { trades: Array<{ id: Id<'transactions'>; completedAt: number; side: string; seller: { name: string }; buyer: { name: string }; listingGameId: string; vehicleGameId: string; source: string; price: number }>; canLoadMore: boolean; onLoadMore: () => void }) {
  return <section className="card section-card"><div className="section-title"><div><span className="eyebrow">ARAÇ HAREKETLERİ</span><h2>Alış ve satış geçmişi</h2></div></div>{trades.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>Tarih</th><th>Tür</th><th>Taraflar</th><th>İlan / araç</th><th>Kaynak</th><th>Tutar</th></tr></thead><tbody>{trades.map((trade) => <tr key={`${trade.id}-${trade.side}`}><td><strong>{new Date(trade.completedAt).toLocaleDateString('tr-TR')}</strong><small>{new Date(trade.completedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</small></td><td><span className={`status-badge ${trade.side === 'Alış' ? 'active' : 'admin'}`}>{trade.side}</span></td><td>{trade.seller.name} → {trade.buyer.name}</td><td><strong>{trade.listingGameId}</strong><small>{trade.vehicleGameId}</small></td><td>{trade.source}</td><td><strong>{fmt(trade.price)} ₺</strong></td></tr>)}</tbody></table></div> : <div className="empty-state"><Icon name="receipt" /><h3>Araç işlemi yok</h3></div>}{canLoadMore ? <button className="btn load-more" onClick={onLoadMore}>Daha fazla yükle</button> : null}</section>;
}

function StoreHistory({ purchases, canLoadMore, onLoadMore }: { purchases: Array<{ id: Id<'storePurchases'>; platform: 'ios' | 'android'; productId: string; coins: number; tkTokens: number; externalTransactionId: string; bonusPromotionCount: number; status: 'granted' | 'refunded'; environment?: string; verifiedAt: number; refundedAt?: number; finalizationStatus?: 'not_required' | 'pending' | 'completed' | 'failed' }>; canLoadMore: boolean; onLoadMore: () => void }) {
  return <section className="card section-card"><div className="section-title"><div><span className="eyebrow">GERÇEK PARA İŞLEMLERİ</span><h2>App Store ve Play Store geçmişi</h2><p>Oyuncunun doğrulanmış bütün mağaza satın alımları.</p></div></div>{purchases.length ? <div className="table-wrap"><table className="tbl"><thead><tr><th>Tarih</th><th>Platform</th><th>Ürün</th><th>Ödüller</th><th>Durum</th><th>Sunucu</th></tr></thead><tbody>{purchases.map((purchase) => <tr key={purchase.id}><td><strong>{new Date(purchase.verifiedAt).toLocaleDateString('tr-TR')}</strong><small>{new Date(purchase.verifiedAt).toLocaleTimeString('tr-TR')}</small></td><td><span className={`platform-badge ${purchase.platform}`}>{purchase.platform === 'ios' ? 'App Store' : 'Play Store'}</span></td><td><strong>{purchase.productId}</strong><small>{purchase.externalTransactionId}</small><small>{purchase.environment === 'test' ? 'Test ortamı' : 'Canlı ortam'}</small></td><td><strong>{fmt(purchase.coins)} ₺ · {fmt(purchase.tkTokens)} TK</strong><small>{purchase.bonusPromotionCount} vitrin hakkı</small></td><td><span className={`status-badge ${purchase.status}`}>{purchase.status === 'granted' ? 'Başarılı' : 'İade'}</span></td><td><span className={`status-badge ${purchase.finalizationStatus === 'failed' ? 'failed' : 'completed'}`}>{purchase.finalizationStatus === 'failed' ? 'Hata' : purchase.finalizationStatus === 'pending' ? 'Bekliyor' : 'Tamamlandı'}</span></td></tr>)}</tbody></table></div> : <div className="empty-state"><Icon name="store" /><h3>Mağaza satın alımı yok</h3></div>}{canLoadMore ? <button className="btn load-more" onClick={onLoadMore}>Daha fazla yükle</button> : null}</section>;
}

function AuditHistory({ actions, canLoadMore, onLoadMore }: { actions: Array<{ id: Id<'adminActions'>; action: string; amount?: number; detail?: string; adminName: string; note?: string; createdAt: number }>; canLoadMore: boolean; onLoadMore: () => void }) {
  return <section className="card section-card"><div className="section-title"><div><span className="eyebrow">DENETİM İZİ</span><h2>Bu hesaba yapılan admin işlemleri</h2></div></div>{actions.length ? <div className="timeline">{actions.map((action) => <div className="timeline-item" key={action.id}><i /><div><strong>{action.action}</strong><p>{action.detail ?? action.note ?? 'Açıklama yok'}{action.amount != null ? ` · ${fmt(action.amount)}` : ''}</p><small>{action.adminName} · {new Date(action.createdAt).toLocaleString('tr-TR')}</small></div></div>)}</div> : <div className="empty-state"><Icon name="history" /><h3>Admin işlemi yok</h3></div>}{canLoadMore ? <button className="btn load-more" onClick={onLoadMore}>Daha fazla yükle</button> : null}</section>;
}
