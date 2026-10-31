async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 // Isolated, non-network fixture only; native browser confirmation is not tested here.
 await page.addInitScript(()=>{window.confirm=()=>true;});
 let checks=0;
 for(const width of [390,1280]){
  await page.setViewportSize({width,height:900});await page.goto('http://127.0.0.1:5204/tests/brokerage.html');
  await page.getByRole('button',{name:'Özel araç saatlerini yönet',exact:true}).click();
  const section=page.getByRole('region',{name:'Özel araç kampanyaları'});
  await page.getByLabel('Kampanya adı',{exact:true}).fill('Akşam fırsatları');
  await page.getByLabel('Kampanya başlangıcı').fill('2026-10-22T18:00');
  await page.getByLabel('Kampanya bitişi').fill('2026-10-22T20:00');
  await section.getByRole('button',{name:'Taslağı kaydet',exact:true}).click();
  await section.getByRole('button',{name:'Doğrulanan taslağı yayınla'}).waitFor();
  await page.getByLabel('Kampanya adı',{exact:true}).fill('Kaydedilmemiş');
  if(await section.getByRole('button',{name:'Doğrulanan taslağı yayınla'}).isEnabled())throw Error('Dirty publication enabled');
  await section.getByRole('button',{name:'Taslağı kaydet',exact:true}).click();
  await section.getByRole('button',{name:'Doğrulanan taslağı yayınla'}).click();
  if(await page.getByLabel('Kampanya adı',{exact:true}).isEnabled())throw Error('Published campaign editable');
  await section.getByRole('button',{name:'Kampanyayı kapat',exact:true}).click();
  if(await section.getByRole('button',{name:'Kampanyayı kapat',exact:true}).count())throw Error('Disable failed');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Horizontal overflow');
  checks++;
 }
 if(errors.length)throw Error(errors.join('\n'));console.log(JSON.stringify({checks,errors,isolatedFixture:true,liveWrites:false}));
}
