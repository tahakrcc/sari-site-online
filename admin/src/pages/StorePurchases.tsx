import { useMemo, useState } from 'react';
import { usePaginatedQuery } from 'convex/react';
import { Link } from 'react-router-dom';

import { api } from '../../../convex/_generated/api';
import { Icon } from '../components/Icon';

const fmt = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

export function StorePurchases() {
  const purchases = usePaginatedQuery(api.adminOperations.storePurchasesPaged, {}, { initialNumItems: 50 });
  const [platform, setPlatform] = useState<'all' | 'ios' | 'android'>('all');
  const [status, setStatus] = useState<'all' | 'granted' | 'refunded' | 'failed'>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => purchases.results.filter((purchase) => {
    const term = search.trim().toLocaleLowerCase('tr-TR');
    return (platform === 'all' || purchase.platform === platform)
      && (status === 'all' || (status === 'failed' ? purchase.finalizationStatus === 'failed' : purchase.status === status))
      && (!term || `${purchase.playerName} ${purchase.username} ${purchase.productId} ${purchase.id}`.toLocaleLowerCase('tr-TR').includes(term));
  }), [purchases.results, platform, status, search]);

  const summary = useMemo(() => purchases.results.reduce((result, purchase) => ({
    count: result.count + (purchase.status === 'granted' ? 1 : 0),
    coins: result.coins + (purchase.status === 'granted' ? purchase.coins : 0),
    refunds: result.refunds + (purchase.status === 'refunded' ? 1 : 0),
    failed: result.failed + (purchase.finalizationStatus === 'failed' ? 1 : 0),
  }), { count: 0, coins: 0, refunds: 0, failed: 0 }), [purchases.results]);

  return <div className="stack">
    <section className="mini-metrics">
      <div><span>Yüklenen kayıt</span><strong>{fmt(purchases.results.length)}</strong></div>
      <div><span>Başarılı satın alma</span><strong>{fmt(summary.count)}</strong></div>
      <div><span>Verilen oyun parası</span><strong>{fmt(summary.coins)}</strong></div>
      <div className={summary.failed ? 'danger-metric' : ''}><span>Sunucu tamamlama hatası</span><strong>{fmt(summary.failed)}</strong></div>
    </section>

    <section className="card section-card">
      <div className="section-title"><div><span className="eyebrow">MAĞAZA KAYITLARI</span><h2>App Store ve Play Store geçmişi</h2><p>Doğrulanmış satın alma, iade ve sunucu tamamlama durumları.</p></div></div>
      <div className="filterbar">
        <div className="search-box"><Icon name="search" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Oyuncu, ürün veya işlem ara" /></div>
        <select aria-label="Platform filtresi" value={platform} onChange={(event) => setPlatform(event.target.value as typeof platform)}><option value="all">Tüm platformlar</option><option value="ios">App Store</option><option value="android">Play Store</option></select>
        <select aria-label="Durum filtresi" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}><option value="all">Tüm durumlar</option><option value="granted">Başarılı</option><option value="refunded">İade</option><option value="failed">Tamamlama hatası</option></select>
      </div>

      {purchases.status === 'LoadingFirstPage' ? <div className="empty-state"><span className="spinner" />Kayıtlar yükleniyor…</div> : filtered.length === 0 ? <div className="empty-state"><Icon name="store" size={28} /><h3>Kayıt bulunamadı</h3><p>Filtreleri değiştirerek yeniden dene.</p></div> : <div className="table-wrap"><table className="tbl"><thead><tr><th>Tarih</th><th>Oyuncu</th><th>Platform / ürün</th><th>Oyun parası</th><th>Durum</th><th>Tamamlama</th></tr></thead><tbody>{filtered.map((purchase) => <tr key={purchase.id}>
        <td><strong>{new Date(purchase.verifiedAt).toLocaleDateString('tr-TR')}</strong><small>{new Date(purchase.verifiedAt).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })}</small></td>
        <td><Link to={`/players/${purchase.playerId}`}>{purchase.playerName}</Link><small>@{purchase.username}</small></td>
        <td><span className={`platform-badge ${purchase.platform}`}><Icon name={purchase.platform === 'ios' ? 'mobile' : 'store'} />{purchase.platform === 'ios' ? 'App Store' : 'Play Store'}</span><small>{purchase.productId}</small></td>
        <td><strong>{fmt(purchase.coins)}</strong><small>{purchase.bonusPromotionCount ? `+${purchase.bonusPromotionCount} vitrin hakkı` : 'Bonus yok'}</small></td>
        <td><span className={`status-badge ${purchase.status}`}>{purchase.status === 'granted' ? 'Başarılı' : 'İade edildi'}</span>{purchase.environment === 'test' ? <small>Test işlemi</small> : null}</td>
        <td><span className={`status-badge ${purchase.finalizationStatus === 'failed' ? 'failed' : 'completed'}`}>{finalizationLabel(purchase.finalizationStatus)}</span>{purchase.finalizationError ? <small className="text-danger" title={purchase.finalizationError}>{purchase.finalizationError}</small> : null}</td>
      </tr>)}</tbody></table></div>}
      {purchases.status === 'CanLoadMore' ? <button className="btn load-more" onClick={() => purchases.loadMore(50)}>Daha fazla kayıt yükle</button> : null}
    </section>
  </div>;
}

function finalizationLabel(status?: 'not_required' | 'pending' | 'completed' | 'failed') {
  if (status === 'failed') return 'Hata';
  if (status === 'pending') return 'Bekliyor';
  if (status === 'not_required') return 'Gerekmedi';
  return 'Tamamlandı';
}
