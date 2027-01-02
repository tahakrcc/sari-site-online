import {useState} from 'react';
import {useLocation} from 'react-router-dom';
import {apiRequest} from '../demoSession';

export const plans: Record<string,[string,string,number,number,(x:number)=>string]> = {
  'tk-chests':['Sandık dağılımı','Nadir ödül oranı (%)',0,100,x=>'Standart ödül oranı %'+(100-x)],
  'tk-collectibles':['Koleksiyon serisi','Üretim adedi',1,9999,x=>'Seri 0001 – '+String(x).padStart(4,'0')],
  'battle-pass':['Sezon planı','Seviye sayısı',1,100,x=>'Toplam '+(x*500)+' deneyim puanı'],
  'release-features':['Kademeli erişim','Erişim yüzdesi',0,100,x=>'1.000 hesaptan '+(x*10)+' tanesi'],
  'listings/generate':['Toplu ilan planı','Her model için ilan adedi',1,50,x=>'İki model için '+(2*x)+' ilan'],
  'listings/emergency':['Acil satış indirimi','İndirim yüzdesi',1,90,x=>'100.000 ₺ için '+(100000-x*1000)+' ₺'],
  'auctions':['Açık artırma','Artış miktarı (₺)',1,100000,x=>'İlk teklif en az '+(100000+x)+' ₺'],
  'mobile-release':['Sürüm uyumluluğu','Minimum derleme numarası',1,99999,x=>'Örnek derleme 67 · '+(x>67?'Güncelleme gerekli':'Uyumlu')],
};

export function Planning() {
  const module=useLocation().pathname.slice(1);
  const plan=plans[module];
  const [value,setValue]=useState('');
  const [notice,setNotice]=useState('');
  const [busy,setBusy]=useState(false);
  const preview=plan?plan[4](Number(value)):value.trim();
  const valid=plan ? !!value && Number.isInteger(+value) && +value>=plan[2] && +value<=plan[3] : !!preview;
  return <section className="card section-card">
    <h2>{plan?.[0] ?? (module==='broadcast'?'Bildirim taslağı':'Duyuru taslağı')}</h2>
    <p className="muted">Ödev simülasyonu · Hesaplamayı denetim günlüğüne kaydedebilirsin. Oyunculara gönderim yapılmaz.</p>
    <form className="stack" onSubmit={async e=>{
      e.preventDefault();
      if(!valid || busy) return;
      setBusy(true);
      try {
        await apiRequest('operations',{module,value:plan?value+' → '+preview:preview});
        setNotice('Denetim günlüğüne kaydedildi.');
      } catch(err) {setNotice((err as Error).message);}
      finally {setBusy(false);}
    }}>
      <label>{plan?.[1] ?? 'Mesaj'}<input name="scenario" value={value} type={plan?'number':'text'}
        min={plan?.[2]} max={plan?.[3]} maxLength={120} required onChange={e=>{setValue(e.target.value);setNotice('');}}/></label>
      <output>{valid ? preview : plan ? plan[2]+' – '+plan[3]+' aralığında değer girin.' : 'Mesaj bekleniyor.'}</output>
      <button className="btn primary" disabled={!valid || busy}>Planı kaydet</button>
      {notice && <p role="status">{notice}</p>}
    </form>
  </section>;
}

export function Health() {
  const [status,setStatus]=useState('');
  return <section className="card section-card"><h2>Java servis durumu</h2>
    <button className="btn" onClick={async()=>{
      try {
        const check=await apiRequest<{status:string;version:string;count:number}>('health');
        setStatus(check.status+' · '+check.version+' · '+check.count+' kampanya');
      } catch(err) {setStatus((err as Error).message);}
    }}>Servisi kontrol et</button>
    <p role="status">{status}</p>
  </section>;
}
