import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrokerageSkills } from '../../components/brokerage/brokerage-skills';
import { BrokerageInspection } from '../../components/brokerage/brokerage-inspection';
import { BrokeragePurchase } from '../../components/brokerage/brokerage-purchase';
function Fixture(){
 const [tab,setTab]=useState('skills'),[offline,setOffline]=useState(false),[bought,setBought]=useState('');
 return <main style={{padding:16,maxWidth:640,margin:'auto',fontFamily:'sans-serif'}}>
  <p>İZOLE TEST · Örnek veriler · Sunucu bağlantısı yok · Gerçek cihaz testi değildir</p>
  <nav style={{display:'flex',flexWrap:'wrap',gap:8,marginBottom:16}}>{['skills','inspection','purchase'].map(key=><button key={key} onClick={()=>setTab(key)}>{key}</button>)}<label><input type="checkbox" checked={offline} onChange={e=>setOffline(e.target.checked)}/>Çevrimdışı</label></nav>
  {tab==='skills'?<BrokerageSkills offline={offline}/>:tab==='inspection'?<BrokerageInspection sessionId="fixture-session" offline={offline} busy={false} onAppeal={async()=>{}}/>:<BrokeragePurchase sessionId="fixture-session" offline={offline} onPurchased={setBought}/>}
  {bought&&<p role="status">Alınan araç: {bought}</p>}
 </main>;
}
createRoot(document.getElementById('root')).render(<Fixture/>);
