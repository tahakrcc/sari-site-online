import { useState } from 'react';
import { Link } from 'react-router-dom';
import { usePaginatedQuery } from 'convex/react';
import { api } from '../../../convex/_generated/api';

const fmt = (n: number) => new Intl.NumberFormat('tr-TR').format(n);

export function Transactions() {
  const [listing, setListing] = useState('');
  const [vehicle, setVehicle] = useState('');
  const history = usePaginatedQuery(api.adminOperations.transactionsPaged, { listingGameId: listing.trim() || undefined, vehicleGameId: vehicle.trim() || undefined }, { initialNumItems: 40 });
  return <>
    <div className="row2"><input value={listing} onChange={(e) => setListing(e.target.value)} placeholder="İlan no" /><input value={vehicle} onChange={(e) => setVehicle(e.target.value)} placeholder="Araç no" /></div>
    <table className="tbl"><thead><tr><th>Tarih</th><th>Satıcı</th><th>Alıcı</th><th>İlan / araç</th><th>Kaynak</th><th>Fiyat</th></tr></thead><tbody>
      {history.results.map((tx) => <tr key={tx.id}>
        <td>{new Date(tx.completedAt).toLocaleString('tr-TR')}</td>
        <td>{tx.seller.id ? <Link to={`/players/${tx.seller.id}`}>{tx.seller.name}</Link> : tx.seller.name}</td>
        <td>{tx.buyer.id ? <Link to={`/players/${tx.buyer.id}`}>{tx.buyer.name}</Link> : tx.buyer.name}</td>
        <td>{tx.listingGameId}<br /><span className="muted">{tx.vehicleGameId}</span></td><td>{tx.source === 'brokerage' ? 'Simsarlık' : tx.source}</td><td>{fmt(tx.price)} ₺</td>
      </tr>)}
    </tbody></table>
    {history.status === 'CanLoadMore' ? <button className="btn" onClick={() => history.loadMore(40)}>Daha fazla</button> : null}
  </>;
}
