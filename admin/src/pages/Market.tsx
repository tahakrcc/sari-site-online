import { useEffect, useState, type FormEvent } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { apiRequest } from '../demoSession';

type Vehicle = {id:string; brand:string; model:string; owner:string};
type Listing = {id:number; vehicle_id:string; seller:string; price:number; sold:boolean};
type Offer = {id:number; listing_id:number; buyer:string; amount:number};
type Sale = {id:number; vehicle_id:string; seller:string; buyer:string; amount:number};
type Data = {vehicles:Vehicle[]; listings:Listing[]; offers:Offer[]; transactions:Sale[]; players:{id:string;name:string}[]};
type Log = {id:number; username:string; operation:string; logged:string};
const money = (n:number) => n.toLocaleString('tr-TR') + ' ₺';

export function Market() {
  const path = useLocation().pathname;
  const [data,setData] = useState<Data>();
  const [query,setQuery] = useState('');
  const [notice,setNotice] = useState('');
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  async function load(endpoint:string, body?:object) {
    setBusy(true); setError(''); setNotice('');
    try {
      setData(await apiRequest<Data>(endpoint,body));
      if (body) setNotice('İşlem kaydedildi.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  }
  useEffect(() => { void load('market'); }, []);
  function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    if (path === '/listings/new') void load('listings',{vehicle:fields.get('vehicle'),price:Number(fields.get('amount'))});
    if (path === '/system-buyer') void load('offers',{listing:Number(fields.get('listing')), buyer:fields.get('buyer'),amount:Number(fields.get('amount'))});
  }
  if (!data) return <p role={error?'alert':'status'}>{error || 'Pazar yükleniyor…'}</p>;
  const open = data.listings.filter(l=>!l.sold);
  const eligible = data.vehicles.filter(v=>!open.some(l=>l.vehicle_id===v.id));
  const currentOffers = data.offers.filter(o=>open.some(l=>l.id===o.listing_id));
  const listing = path==='/listings/new';
  const buyer = path==='/system-buyer';
  const seller = path==='/system-seller';
  const catalog = path==='/models/new';
  const title = catalog?'Araç kataloğu':listing?'Yeni satış ilanı':buyer?'Alıcı teklifi':seller?'Teklifleri değerlendir':'Satış geçmişi';
  const headings = catalog?['Kod','Marka','Model','Sahibi']:seller?['Teklif','İlan','Alıcı','Tutar']:listing||buyer?['İlan','Araç','Satıcı','Fiyat']:['Araç','Satıcı','Alıcı','Tutar'];
  const rows = catalog?data.vehicles.map(v=>[v.id,v.brand,v.model,v.owner]):
    seller?currentOffers.map(o=>[o.id,o.listing_id,o.buyer,money(o.amount)]):
    listing||buyer?open.map(l=>[l.id,l.vehicle_id,l.seller,money(l.price)]):
    data.transactions.map(t=>[t.vehicle_id,t.seller,t.buyer,money(t.amount)]);
  return <section className="card section-card">
    <div className="section-title"><h2>{title}</h2><button className="btn" disabled={busy} onClick={()=>load('market')}>Pazarı yenile</button></div>
    <p className="muted">Ödev pazarı · {open.length} açık ilan · {data.transactions.length} satış</p>
    {(listing||buyer) && <form className="filterbar" onSubmit={submit}>
      {listing ? <label>Araç<select name="vehicle" required>{eligible.map(v=><option key={v.id} value={v.id}>{v.id} · {v.brand} {v.model}</option>)}</select></label>
       : <><label>İlan<select name="listing" required>{open.map(l=><option key={l.id} value={l.id}>#{l.id} · {l.vehicle_id}</option>)}</select></label>
       <label>Alıcı<select name="buyer" required>{data.players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label></>}
      <label>Tutar<input type="number" min="1" max="100000000" name="amount" required /></label>
      <button className="btn primary" disabled={busy || !(listing?eligible:open).length}>{listing?'İlanı kaydet':'Teklif ver'}</button>
    </form>}
    {error && <p className="error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    <input aria-label="Kayıt ara" placeholder="Kayıt ara" value={query} onChange={e=>setQuery(e.target.value)} />
    <table className="tbl"><thead><tr>{headings.map(h=><th key={h}>{h}</th>)}{seller&&<th>İşlem</th>}</tr></thead>
      <tbody>{rows.filter(r=>r.join(' ').toLowerCase().includes(query.toLowerCase())).map((r,i)=><tr key={i}>
        {r.map((v,j)=><td key={j}>{v}</td>)}
        {seller&&<td><button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Teklif kabul edilip araç devredilsin mi?')) void load('sales',{offer:r[0]});}}>Teklifi kabul et</button></td>}
      </tr>)}</tbody></table>
    {!rows.length && <p>Henüz kayıt yok.</p>}
    <p><Link to="/listings/new">İlan oluştur</Link> · <Link to="/system-buyer">Teklifler</Link> · <Link to="/system-seller">Satış onayı</Link> · <Link to="/transactions">Geçmiş</Link></p>
  </section>;
}

type Account = {username:string; role:string; label:string};
export function Audit() {
  const [accounts,setAccounts]=useState<Account[]>([]);
  const [pending,setPending]=useState(false);
  async function loadAccounts(change?:object) {
    setPending(true);
    setError('');
    try {
      setAccounts(await apiRequest<Account[]>('roles',change));
      setLogs(await apiRequest<Log[]>('audit'));
    } catch (e) {setError((e as Error).message);}
    finally {setPending(false);}
  }
  const [logs,setLogs]=useState<Log[]>([]);
  const [query,setQuery]=useState('');
  const [error,setError]=useState('');
  useEffect(()=>{void loadAccounts();},[]);
  return <section className="card section-card"><h2>Panel rolleri</h2>
    <div className="filterbar">{accounts.map(a=><label key={a.username}>{a.username}
      {a.role==='admin'? <strong>{a.label}</strong> :
      <select aria-label={a.username+' rolü'} value={a.role} disabled={pending} onChange={e=>{
        const role=e.target.value;
        if(window.confirm('Rol değişince bu hesabın oturumu kapanacak. Onaylıyor musun?')) void loadAccounts({username:a.username,role});
      }}>
        <option value="support">Destek Personeli</option><option value="moderator">Moderatör</option>
      </select>}</label>)}</div>
    <h2>Son 100 yönetici işlemi</h2>
    <input aria-label="Günlük ara" placeholder="Hesap veya işlem" value={query} onChange={e=>setQuery(e.target.value)} />
    {error&&<p role="alert">{error}</p>}
    <table className="tbl"><thead><tr><th>Tarih</th><th>Hesap</th><th>İşlem</th></tr></thead>
    <tbody>{logs.filter(l=>(l.username+' '+l.operation).includes(query)).map(l=><tr key={l.id}><td>{l.logged}</td><td>{l.username}</td><td>{l.operation}</td></tr>)}</tbody></table>
  </section>;
}
