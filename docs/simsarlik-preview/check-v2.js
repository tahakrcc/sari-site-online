async page=>{
 const root='http://127.0.0.1:8767/docs/simsarlik-preview/';
 const path='/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/';
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const checks=[];
 for(const width of [390,360,320]){
  await page.setViewportSize({width,height:width===320?568:844});
  for(const id of ['yetenek','bulundu','gorusme']){
   await page.goto(root+'?screen='+id);
   if(id==='bulundu')await page.locator('#vehicle-3d.ready').waitFor();
   if(id==='gorusme')await page.evaluate(()=>new Promise((resolve,reject)=>{const i=new Image();i.onload=resolve;i.onerror=reject;i.src='npc-sanayi-v2.png';}));
   checks.push({id,width,...await page.locator('.selected').evaluate(e=>({overflow:e.scrollWidth>innerWidth,inner:[...e.querySelectorAll('.body')].some(b=>b.scrollWidth>b.clientWidth+1),skills:e.querySelectorAll('.skill').length,answers:e.querySelectorAll('.answer').length}))});
   if(width===390||id==='gorusme')await page.screenshot({path:path+id+'-v2-'+width+'.png'});
  }
 }
 const input=page.locator('#offer-value');const send=page.locator('#offer-submit');
 const initiallyLocked=await input.isDisabled();
 await page.locator('#reply-options button').nth(0).click();
 await page.locator('#reply-options button').nth(1).click();
 const unlocked=await input.isEnabled();
 await input.fill('-10');await send.click();const invalid=await page.locator('#offer-note').innerText();
 await input.fill('600000');await send.click();const rejected=await page.locator('#npc-says').innerText();
 await input.fill('680000');await send.click();const counter=await page.locator('#npc-says').innerText();
 await input.fill('720000');await send.click();const accepted=await page.locator('#npc-says').innerText();
 const lockedAfterAccept=await input.isDisabled();
 await page.locator('#deal-link').click();const payment=await page.locator('.selected .amount').innerText();
 await page.setViewportSize({width:1320,height:1100});await page.goto(root);
 await page.evaluate(()=>{for(const e of document.querySelectorAll('.tile'))if(!['yetenek','bulundu','gorusme'].includes(e.id))e.remove();});
 await page.locator('#vehicle-3d.ready').waitFor();
 await page.screenshot({path:path+'revizyon-v2-genel.png',fullPage:true});
 return {checks,errors,initiallyLocked,unlocked,invalid,rejected,counter,accepted,lockedAfterAccept,payment};
}
