async page => {
 const url='http://127.0.0.1:8767/docs/simsarlik-preview/expressions.html';
 await page.setViewportSize({width:320,height:800});
 await page.route('**/bg03-ciftlik-v1.*',route=>route.abort());
 await page.goto(url+'?seller=hasan');
 await page.waitForFunction(()=>document.querySelector('#stage').style.backgroundImage.includes('fallback-v1.webp'));
 await page.route('**/fallback-v1.*',route=>route.abort());
 await page.reload();
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.seller==='hasan');
 await page.waitForLoadState('networkidle');
 if(await page.locator('#stage').evaluate(el=>getComputedStyle(el).backgroundImage)!=='none') throw Error('Solid fallback missing');
 await page.locator('button[data-expression="angry"]').focus();
 await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('#stage').dataset.expression==='angry');
 await page.locator('body').evaluate(el=>el.style.fontSize='28px');
 if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth)) throw Error('Large text overflow');
 const clipped=await page.locator('button,select').evaluateAll(els=>els.some(el=>el.scrollWidth>el.clientWidth+2));
 if(clipped) throw Error('Large text clipped');
 await page.screenshot({path:'/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/expression-large-text-320.png',fullPage:true});
 await page.unroute('**/bg03-ciftlik-v1.*');
 await page.unroute('**/fallback-v1.*');
 return {backgroundFallback:true,solidFallback:true,keyboardActivation:true,largeText200Percent:true};
}
