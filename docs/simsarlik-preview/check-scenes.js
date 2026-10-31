async page => {
 const base='http://127.0.0.1:8767/docs/simsarlik-preview/?screen=gorusme&scene=';
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 const checks=[];
 for(const width of [320,360,390]) for(const scene of ['murat','villa-a','villa-b','galeri-a','galeri-b','apartman-a','apartman-b','otopark','ciftlik','kucuk-galeri','oto-pazari']) {
  await page.setViewportSize({width,height:width===320?568:844});
  await page.goto(base+scene);
  await page.waitForFunction(()=>document.querySelector('#gorusme').dataset.sceneReady==='loaded');
  const result=await page.locator('#gorusme').evaluate(root=>({
   overflow:document.documentElement.scrollWidth>innerWidth || [...root.querySelectorAll('.body')].some(e=>e.scrollWidth>e.clientWidth+1),
   options:root.querySelectorAll('select option').length,
   answers:root.querySelectorAll('#reply-options button').length,
   seller:root.dataset.sellerName,
   format:root.dataset.sceneFormat,
  }));
  if(result.overflow||result.options!==11||result.answers!==3||result.format!=='webp') throw Error(JSON.stringify({width,scene,...result}));
  checks.push({width,scene,...result});
 }
 await page.locator('#reply-options button').nth(1).click();
 await page.locator('#offer-value').fill('720000');
 await page.locator('#offer-submit').click();
 if(!await page.locator('#offer-value').isDisabled()) throw Error('Offer not locked');
 if(!(await page.locator('#chat-log').textContent()).includes('Orhan:')) throw Error('Wrong speaker');
 await page.route('**/villa-owner-v1.webp',route=>route.abort());
 await page.goto(base+'villa-a');
 await page.waitForFunction(()=>document.querySelector('#gorusme').dataset.sceneReady==='loaded');
 if(await page.locator('#gorusme').getAttribute('data-scene-format')!=='png') throw Error('PNG fallback missing');
 await page.route('**/villa-owner-v1.png',route=>route.abort());
 await page.goto(base+'villa-a');
 await page.waitForFunction(()=>document.querySelector('#gorusme').dataset.sceneReady==='fallback');
 await page.locator('#reply-options button').nth(0).click();
 const fallback=await page.locator('.scene-state').innerText();
 await page.unroute('**/villa-owner-v1.png');
 await page.unroute('**/villa-owner-v1.webp');
 await page.goto(base+'invalid');
 await page.waitForFunction(()=>document.querySelector('#gorusme').dataset.sceneReady==='loaded');
 if(await page.locator('#gorusme').getAttribute('data-seller-name')!=='Murat') throw Error('Invalid fallback');
 await page.goto(base+'kucuk-galeri');
 await page.waitForFunction(()=>document.querySelector('#gorusme').dataset.sceneReady==='loaded');
 await page.screenshot({path:'/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/selim-390.png'});
 if(errors.length) throw Error(errors.join('\n'));
 return {checks,errors,fallback,offer:'accepted and locked',invalidScene:'Murat'};
}
