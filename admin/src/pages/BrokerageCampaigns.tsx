import { useRef,useState } from 'react';
import { useMutation,useQuery } from 'convex/react';
import { makeFunctionReference,type FunctionArgs,type FunctionReturnType } from 'convex/server';
import type { BrokerageCampaignApi as API } from '../../../shared/brokerageCampaignApi';
import { campaignLocalTime,campaignTimestamp } from '../../../shared/brokerageCampaignTime';

const list=makeFunctionReference<'query',FunctionArgs<API['list']>,FunctionReturnType<API['list']>>('brokerageCampaignAdmin:list');
const preview=makeFunctionReference<'query',FunctionArgs<API['preview']>,FunctionReturnType<API['preview']>>('brokerageCampaignAdmin:preview');
const save=makeFunctionReference<'mutation',FunctionArgs<API['saveDraft']>,FunctionReturnType<API['saveDraft']>>('brokerageCampaignAdmin:saveDraft');
const publish=makeFunctionReference<'mutation',FunctionArgs<API['publish']>,FunctionReturnType<API['publish']>>('brokerageCampaignAdmin:publish');
const disable=makeFunctionReference<'mutation',FunctionArgs<API['disable']>,FunctionReturnType<API['disable']>>('brokerageCampaignAdmin:disable');
type Row=FunctionReturnType<API['saveDraft']>;
export function BrokerageCampaigns(){
 const [cursors,setCursors]=useState<(string|null)[]>([null]);
 const page=useQuery(list,{paginationOpts:{numItems:20,cursor:cursors[cursors.length-1]}});
 const [selected,setSelected]=useState<Row|null>(null),[name,setName]=useState(''),[start,setStart]=useState(''),[end,setEnd]=useState(''),[priority,setPriority]=useState('0'),[pool,setPool]=useState('');
 const [error,setError]=useState(''),[busy,setBusy]=useState(false);const lock=useRef(false);
 const validation=useQuery(preview,selected?{id:selected.id}:'skip');
 const saveDraft=useMutation(save),publishDraft=useMutation(publish),disableCampaign=useMutation(disable);
 const choose=(row:Row|null)=>{setSelected(row);setName(row?.name??'');setStart(row?campaignLocalTime(row.startsAt):'');setEnd(row?campaignLocalTime(row.endsAt):'');setPriority(String(row?.priority??0));setPool(row?.candidateIds.join('\n')??'');setError('');};
 const run=async(action:()=>Promise<Row>)=>{if(lock.current)return;lock.current=true;setBusy(true);setError('');try{choose(await action());}catch(cause){setError(cause instanceof Error?cause.message:'İşlem tamamlanamadı.');}finally{lock.current=false;setBusy(false);}};
 const changed=!!selected&&(name!==selected.name||start!==campaignLocalTime(selected.startsAt)||end!==campaignLocalTime(selected.endsAt)||priority!==String(selected.priority)||pool!==selected.candidateIds.join('\n'));
 const immutable=selected!==null&&selected.status!=='draft';
 const submit=()=>{
  const startsAt=campaignTimestamp(start),endsAt=campaignTimestamp(end),p=Number(priority);
  const ids=pool.split(/[\s,]+/).filter(Boolean);
  if(startsAt===null||endsAt===null||endsAt<=startsAt||!/^\d+$/.test(priority)||!Number.isSafeInteger(p)||p>1000||ids.length>40||new Set(ids).size!==ids.length){setError('Tarih, öncelik veya havuz geçersiz. En fazla 40 farklı aday kullan.');return;}
  void run(()=>saveDraft({...(selected?{id:selected.id}:{}),expectedRevision:selected?.revision??0,name,startsAt,endsAt,priority:p,candidateIds:ids as Row['candidateIds']}));
 };
 return <section className="card stack" aria-label="Özel araç kampanyaları">
  <h3>Özel araç saatleri</h3><p className="muted">Saatler UTC+03:00. Kampanya başına bir karşılaşma; özel araç temiz veya kârlı olmak zorunda değildir.</p>
  <button className="btn" disabled={busy} onClick={()=>{if(!changed||window.confirm('Kaydedilmemiş değişiklikler bırakılsın mı?'))choose(null);}}>Yeni taslak</button>
  {page?.page.map(row=><button className="btn" key={row.id} disabled={busy} onClick={()=>{if(!changed||window.confirm('Kaydedilmemiş değişiklikler bırakılsın mı?'))choose(row);}}>{row.name} · {row.status==='draft'?'Taslak':row.status==='published'?'Yayında':'Kapalı'} · arama {row.startedCount} / bulundu {row.foundCount} / alım {row.purchasedCount}</button>)}
  <div className="brokerage-tabs"><button className="btn" disabled={cursors.length===1||busy} onClick={()=>setCursors(cursors.slice(0,-1))}>Önceki sayfa</button><button className="btn" disabled={!page||page.isDone||busy} onClick={()=>page&&setCursors([...cursors,page.continueCursor])}>Sonraki sayfa</button></div>
  <label>Ad<input aria-label="Kampanya adı" value={name} disabled={immutable||busy} maxLength={80} onChange={e=>setName(e.target.value)}/></label>
  <label>Başlangıç · UTC+03:00<input aria-label="Kampanya başlangıcı" type="datetime-local" value={start} disabled={immutable||busy} onChange={e=>setStart(e.target.value)}/></label>
  <label>Bitiş · UTC+03:00<input aria-label="Kampanya bitişi" type="datetime-local" value={end} disabled={immutable||busy} onChange={e=>setEnd(e.target.value)}/></label>
  <label>Öncelik · 0–1000<input aria-label="Kampanya önceliği" inputMode="numeric" value={priority} disabled={immutable||busy} onChange={e=>setPriority(e.target.value)}/></label>
  <label>Aday kimlikleri · satır başına bir<textarea aria-label="Kampanya aday havuzu" value={pool} disabled={immutable||busy} onChange={e=>setPool(e.target.value)}/></label><small>Boş bırakılırsa normal havuz ve risk dağılımı kullanılır. Kimliklerin yayınlanmış ve geçerli olması sunucuda denetlenir.</small>
  <button className="btn" disabled={immutable||busy||!name.trim()} onClick={submit}>Taslağı kaydet</button>
  {validation&&<div><p>{validation.rule}</p><p>{validation.inheritsNormalRisk?'Normal havuz kullanılıyor.':'Özel aday havuzu kullanılıyor.'}</p>{validation.errors.map(e=><p role="alert" key={e}>{e}</p>)}{validation.overlaps.length>0&&<p>Çakışan kampanyalar: {validation.overlaps.map(r=>`${r.name} (öncelik ${r.priority})`).join(', ')}</p>}</div>}
  {selected?.status==='draft'&&<button className="btn primary" disabled={busy||changed||!validation?.valid} onClick={()=>{if(window.confirm('Bu kampanya belirtilen saatlerde oyunculara açılacak. Yayınlansın mı?'))void run(()=>publishDraft({id:selected.id,expectedRevision:selected.revision}));}}>Doğrulanan taslağı yayınla</button>}
  {selected?.status==='published'&&<button className="btn" disabled={busy} onClick={()=>{if(window.confirm('Yeni katılımları kapat? Başlamış görüşmeler kendi kaydını korur.'))void run(()=>disableCampaign({id:selected.id,expectedRevision:selected.revision}));}}>Kampanyayı kapat</button>}
  {error&&<p role="alert" className="error">{error}</p>}
 </section>;
}
