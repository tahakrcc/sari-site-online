const skillRoot=document.querySelector('#yetenek .body');
if(skillRoot){
 const cards=[...skillRoot.querySelectorAll('.skill')];
 const grid=document.createElement('div');grid.className='skills-grid';cards[0].before(grid);cards.forEach(c=>grid.append(c));
 const sixth=cards[0].cloneNode(true);sixth.querySelector('strong').textContent='Çevre ve Bağlantılar';sixth.querySelector('p').textContent='Daha hızlı araç bul. Seviye 2: arama süresi −%3.';grid.append(sixth);
 for(const c of grid.children){c.querySelector('button').textContent='Geliştir · 10.000 ₺';c.querySelector('button').onclick=()=>{alert(c.querySelector('strong').textContent+' · Seviye 1 → 2\nBedel: 10.000 ₺\nÖnizleme: para kesilmedi.');};}
 skillRoot.querySelector('.notice').textContent='Çevre ve Bağlantılar yeni aramada; diğer yetenekler sonraki görüşmede geçerli olur.';
}
const found=document.querySelector('#bulundu .carpanel');
if(found)found.innerHTML='<div class="model-stage" id="vehicle-3d"><span class="model-status">3D araç yükleniyor…</span><span class="model-label">Gerçek GLB · Parmağınla döndür</span></div><p class="small muted center" style="margin:8px 0 0">Pejo 301 · yerel model önizlemesi</p>';
const talk=document.querySelector('#gorusme .body');
if(talk){
 talk.className='body';
 talk.innerHTML=`<div class="talk-top"><div class="npc-bubble" aria-live="polite"><b>Murat · Sanayi</b><span id="npc-says">Hoş geldin. Aracı konuşalım; aklına takılanı sor.</span></div></div><div class="dialog-dock"><div class="row"><div><h4>Pejo 301</h4><span class="small muted">2017 · 148.000 km (beyan)</span></div><span class="price" id="ask-price">760.000 ₺</span></div><div class="tools"><a class="btn" href="?screen=inceleme">Aracı incele</a><a class="btn" href="?screen=rapor">Bulgularım</a></div><details><summary>Konuşma geçmişi <span id="turn-label">· 0/8</span></summary><div class="chat-log" id="chat-log"></div></details><div class="answers" id="reply-options"></div><label class="offer-label" for="offer-value">Teklifin · ₺</label><form class="offer-row" id="offer-form"><input id="offer-value" type="text" inputmode="numeric" autocomplete="off" placeholder="Önce fiyatı konuşalım" disabled aria-label="Teklif tutarı"><button class="btn primary" id="offer-submit" disabled>Teklif ver</button></form><div class="dialog-note" id="offer-note" aria-live="polite">Pazarlık başlayınca tutarı kendin yazabilirsin.</div><a class="btn primary" id="deal-link" href="?screen=odeme" hidden style="margin-top:8px;display:none">Anlaşmayı incele →</a><a class="link" href="?screen=merkez">Merkeze dön · görüşme sürer</a><div class="dialog-note">Etkileşimli taslak · gerçek para veya alım yok</div></div>`;
 let turn=0,opened=false,accepted=false,closed=false;
 const say=document.getElementById('npc-says'),log=document.getElementById('chat-log'),input=document.getElementById('offer-value'),submit=document.getElementById('offer-submit'),note=document.getElementById('offer-note'),options=document.getElementById('reply-options');
 const money=n=>n.toLocaleString('tr-TR')+' ₺';
 function message(who,text){const p=document.createElement('p');const b=document.createElement('b');b.textContent=(who==='Murat'?(document.querySelector('#gorusme').dataset.sellerName||who):who)+': ';p.append(b,document.createTextNode(text));log.append(p);log.scrollTop=log.scrollHeight;}
 message('Murat',say.textContent);
 function exchange(you,npc){turn++;message('Sen',you);message('Murat',npc);say.textContent=npc;document.getElementById('turn-label').textContent='· '+turn+'/8';if(turn>=8&&!accepted){closed=true;say.textContent='Bugün anlaşamadık. Görüşmeyi burada bitirelim.';note.textContent='Tur sınırına ulaşıldı. Yeni teklif gönderilemez.';}draw();}
 function unlock(){opened=true;talk.querySelector('.dialog-dock').classList.remove('offer-closed');input.placeholder='Örn. 710000';note.textContent='Tutarı yaz. Satıcı kabul, karşı teklif veya ret verebilir.';}
 function draw(){
  input.disabled=submit.disabled=!opened||accepted||closed;
  const entries=opened?[
   ['Bakım geçmişini biraz daha anlatır mısın?',()=>exchange('Bakım geçmişini biraz daha anlatır mısın?','Son bakımını yaptırdım. Belgeleri incelemeden kesin karar verme.')],
   ['Fiyat konusunda biraz daha esnek olur musun?',()=>exchange('Fiyat konusunda biraz daha esnek olur musun?','Makul bir tutar yaz, teklifini değerlendireyim.')],
   ['Aracı kontrol ettirip devam edeceğim.',()=>exchange('Aracı kontrol ettirip devam edeceğim.','Olur, aracı incele düğmesinden kontrol edebilirsin.')]
  ]:[
   ['Aracın bakım geçmişi nasıl?',()=>exchange('Aracın bakım geçmişi nasıl?','Bakımlarını yaptırdım. İstersen belgeleri ve aracı kontrol ettirebilirsin.')],
   ['Fiyatı konuşalım, teklif vermek istiyorum.',()=>{unlock();exchange('Fiyatı konuşalım, teklif vermek istiyorum.','760 bin istiyorum. Senin düşündüğün tutar nedir?');}],
   ['Neden satıyorsun?',()=>exchange('Neden satıyorsun?','İş için başka bir araca geçeceğim. Acele karar verme, önce incele.')]
  ];options.replaceChildren();entries.forEach(([text,fn],i)=>{const btn=document.createElement('button');btn.className='answer';btn.type='button';btn.textContent=(i+1)+'. '+text;btn.disabled=accepted||closed;btn.onclick=fn;options.append(btn);});
 }
 document.getElementById('offer-form').onsubmit=e=>{e.preventDefault();if(!opened||accepted||closed)return;const raw=input.value.trim();if(!/^\d{1,9}$/.test(raw)||Number(raw)<=0){note.textContent='Nokta, virgül veya işaret kullanmadan pozitif bir tam tutar gir.';return;}const amount=Number(raw);if(amount>1000000){note.textContent='Teklif kullanılabilir bakiyeni aşamaz (1.000.000 ₺).';return;}if(amount>760000){note.textContent='Satıcının istediğinden yüksek teklif vermene gerek yok.';return;}
  if(amount>=710000){accepted=true;sessionStorage.setItem('brokerPreviewDeal',String(amount));exchange(money(amount)+' teklif ediyorum.','Tamam, '+money(amount)+' karşılığında anlaşabiliriz. Son onayını ayrıca ver.');const link=document.getElementById('deal-link');link.hidden=false;link.style.display='block';note.textContent='Teklif kabul edildi. Henüz ödeme yapılmadı.';}
  else if(amount>=650000)exchange(money(amount)+' teklif ediyorum.','O tutar düşük kalır. 710.000 ₺ olursa anlaşabiliriz.');
  else exchange(money(amount)+' teklif ediyorum.','Bu teklif benim için çok düşük. Daha makul bir tutar düşünmelisin.');
 };draw();
 const dock=talk.querySelector('.dialog-dock');dock.classList.add('offer-closed');
 const toolbar=talk.querySelector('.tools');toolbar.className='utility-bar';
 const historyButton=document.createElement('button');historyButton.type='button';historyButton.textContent='Geçmiş · 0/8';historyButton.setAttribute('aria-expanded','false');
 const history=talk.querySelector('details');historyButton.onclick=()=>{history.open=!history.open;historyButton.setAttribute('aria-expanded',String(history.open));};toolbar.append(historyButton);
 new MutationObserver(()=>{historyButton.textContent='Geçmiş '+document.getElementById('turn-label').textContent;}).observe(document.getElementById('turn-label'),{childList:true,characterData:true,subtree:true});
 dock.querySelector('a.link').remove();const marker=dock.lastElementChild;if(marker.classList.contains('dialog-note')){marker.className='preview-marker';marker.textContent='ETKİLEŞİMLİ ÖNİZLEME';}

}
const amount=Number(sessionStorage.getItem('brokerPreviewDeal'));
if(Number.isSafeInteger(amount)&&amount>=710000&&amount<=760000){for(const id of ['odeme','sonuc']){const root=document.querySelector('#'+id+' .body');if(root){root.innerHTML=root.innerHTML.replaceAll('710.000 ₺',amount.toLocaleString('tr-TR')+' ₺').replaceAll('718.000 ₺',amount.toLocaleString('tr-TR')+' ₺').replaceAll('282.000 ₺',(1000000-amount).toLocaleString('tr-TR')+' ₺').replaceAll('992.000 ₺','1.000.000 ₺').replaceAll('8.000 ₺','0 ₺').replaceAll('Bu araç pert geçmişli.','Araç henüz incelenmedi.').replaceAll('Ekspertizle doğrulandı. Geçmiş hasar kaydı alım ve sonraki satışta korunur.','Satıcı beyanı doğrulanmadı. Ağır hasar veya pert geçmişi olabilir.').replaceAll('Pert geçmişi araç kaydında korunur.','Bilinmeyen hasar geçmişi temiz kabul edilmez.');}}}
document.querySelectorAll('.boardnote').forEach(e=>e.textContent='V2: altı yetenek, gerçek 3D model ve tam ekran AI sahnesi. Konuşma/teklif örnekleri yerel taslaktır; üretim ekonomisi veya sunucu bağlı değildir.');
import('./scenes.js');
