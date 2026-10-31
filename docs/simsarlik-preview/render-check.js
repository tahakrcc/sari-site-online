async page => {
  const base = 'http://127.0.0.1:8767/docs/simsarlik-preview/';
  const out = '/Users/tk/Desktop/Projeler/sahibinden-oyun/docs/simsarlik-preview/';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.setViewportSize({width:1320,height:1100});
  await page.goto(base+'?board=core');
  await page.locator('.brand').first().waitFor();
  await page.evaluate(() => Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))));
  await page.screenshot({path:out+'ekranlar-genel.png',fullPage:true});
  const ids = ['merkez','arama','bulundu','gorusme','inceleme','rapor','odeme','yetenek','sonuc','menu','gecmis','kontrol','egitim','baglanti'];
  const checks = [];
  for (const width of [390,360,320]) {
    await page.setViewportSize({width,height:width===320?568:width===360?800:844});
    for(const id of ids) {
      await page.goto(base+'?screen='+id);
      await page.evaluate(() => Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))));
      const check = await page.evaluate(()=>({
        overflow:document.documentElement.scrollWidth>innerWidth,
        innerOverflow:[...document.querySelectorAll('.selected .body')].some(e=>e.scrollWidth>e.clientWidth+1),
        brokenImages:[...document.images].filter(i=>!i.complete||i.naturalWidth===0).length,
        answers:document.querySelectorAll('.selected .answer').length
      }));
      checks.push({width,id,...check});
      if(width===390 || (id==='gorusme' && width===320)) await page.screenshot({path:out+id+'-'+width+'.png'});
    }
  }
  await page.goto(base+'?screen=gorusme');
  await page.getByRole('link',{name:'1 Önce kayıtlarını ve aracı kontrol edelim.'}).click();
  const navigationWorks=page.url().includes('screen=inceleme');
  await page.goto(base+'?screen=gorusme');
  await page.addStyleTag({content:'.selected .bubble,.selected .answer{font-size:24px!important}'});
  const largeTextOverflow=await page.locator('.selected .body').evaluate(e=>e.scrollWidth>e.clientWidth+1);
  await page.screenshot({path:out+'gorusme-buyuk-yazi-320.png'});
  return {checks,errors,navigationWorks,largeTextOverflow};
}
