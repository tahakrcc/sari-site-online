async page => {
 const url='http://127.0.0.1:8767/docs/simsarlik-preview/expressions.html';
 const errors=[]; page.on('pageerror',e=>errors.push(e.message));
 let checks=0;
 for(const width of [320,390,1280]) {
  await page.setViewportSize({width,height:900}); await page.goto(url);
  await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='neutral');
  for(const seller of ['emre','kemal','selim','hasan','orhan','murat']) {
  await page.locator('#seller').selectOption(seller);
  await page.waitForFunction(id=>document.querySelector('#stage').dataset.seller===id,seller);
  await page.waitForFunction(()=>document.querySelector('#stage').style.backgroundImage.includes('.webp'));
  for(const expression of ['neutral','pleased','skeptical','angry','deal-ready']) for(const background of ['scene','light','dark']) {
   await page.locator(`button[data-expression="${expression}"]`).click();
   await page.waitForFunction(key=>document.querySelector('#stage').dataset.expression===key,expression);
   await page.locator('#backdrop').selectOption(background);
   if(await page.locator('#stage img.active').count()!==1) throw Error('Active image count');
   const version=seller==='murat' && ['pleased','skeptical'].includes(expression)?'v2':'v1';
   if(!(await page.locator('#stage img.active').getAttribute('src')).endsWith(`${seller}/${expression}-${version}.webp`)) throw Error('Wrong expression asset');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Overflow');
   checks++;
  }
  await page.locator('#backdrop').selectOption('scene');
  if(width===390) await page.screenshot({path:`/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/expression-${seller}-390.png`,fullPage:true});
  }
 }
 await page.emulateMedia({reducedMotion:'reduce'});
 if(await page.locator('#stage img.active').evaluate(el=>getComputedStyle(el).transitionDuration)!=='0s') throw Error('Reduced motion');
 await page.route('**/pleased-v2.*',route=>route.abort());
 await page.goto(url); await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='neutral');
 await page.locator('button[data-expression="pleased"]').click();
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('yüklenemedi'));
 if(await page.locator('#stage').getAttribute('data-expression')!=='neutral') throw Error('Previous image lost');
 await page.unroute('**/pleased-v2.*');
 await page.locator('button[data-expression="pleased"]').click();
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='pleased');
 // Delay one selection until a newer selection has already completed.
 let release; const held=new Promise(resolve=>release=resolve);
 await page.route('**/skeptical-v2.webp',async route=>{await held;await route.continue();});
 await page.locator('button[data-expression="skeptical"]').click();
 await page.locator('button[data-expression="neutral"]').click();
 release(); await page.waitForFunction(()=>document.querySelectorAll('#stage img').length===3);
 if(await page.locator('#stage').getAttribute('data-expression')!=='neutral') throw Error('Stale load won');
 await page.unroute('**/skeptical-v2.webp');
 await page.setViewportSize({width:390,height:900});
 await page.locator('button[data-expression="angry"]').click();
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='angry');
 await page.locator('#backdrop').selectOption('scene');
 await page.screenshot({path:'/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/expression-angry-390.png',fullPage:true});
 await page.locator('button[data-expression="deal-ready"]').click();
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='deal-ready');
 await page.locator('#backdrop').selectOption('light');
 await page.screenshot({path:'/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/expression-deal-ready-390.png',fullPage:true});
 if(errors.length) throw Error(errors.join('\n'));
 await page.route('**/emre/neutral-v1.*',route=>route.abort());
 await page.locator('#seller').selectOption('emre');
 await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('yüklenemedi'));
 if(await page.locator('#stage img.active').count()) throw Error('Wrong seller retained');
 await page.unroute('**/emre/neutral-v1.*');
 await page.locator('button[data-expression="neutral"]').click();
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.seller==='emre');
 let releaseSeller; const heldSeller=new Promise(resolve=>releaseSeller=resolve);
 await page.route('**/kemal/neutral-v1.webp',async route=>{await heldSeller;await route.continue();});
 await page.locator('#seller').selectOption('kemal');
 await page.locator('#seller').selectOption('orhan');
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.seller==='orhan');
 const lateResponse=page.waitForResponse('**/kemal/neutral-v1.webp');
 releaseSeller(); await lateResponse;
 await page.waitForLoadState('networkidle');
 if(await page.locator('#stage img').count()!==1 || !(await page.locator('#stage img.active').getAttribute('src')).includes('/orhan/')) throw Error('Stale seller won');
 await page.unroute('**/kemal/neutral-v1.webp');
 return {checks,errors,reducedMotion:true,failureRetainsPrevious:true,retry:true,latestSelectionWins:true,failedSellerClearsPrevious:true,latestSellerWins:true};
}
