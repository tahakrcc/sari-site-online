async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));let checks=0;
 for(const width of [320,390,1280]){
  await page.setViewportSize({width,height:900});await page.goto('http://127.0.0.1:5205/docs/simsarlik-preview/mobile-controls-test.html');
  const a=await page.getByText('Pazarlık',{exact:true}).boundingBox(),b=await page.getByText('İkna',{exact:true}).boundingBox();
  if(!a||!b||Math.abs(a.y-b.y)>2||b.x<=a.x)throw Error('Skills not two columns');
  if(await page.getByRole('button',{name:'10.000 ₺',exact:true}).count()!==6)throw Error('Missing skill');
  await page.getByRole('checkbox',{name:'Çevrimdışı'}).check();
  if(await page.getByRole('button',{name:'10.000 ₺',exact:true}).first().isEnabled())throw Error('Offline upgrade enabled');
  await page.getByRole('checkbox',{name:'Çevrimdışı'}).uncheck();
  await page.getByRole('button',{name:'10.000 ₺',exact:true}).first().click();
  await page.getByRole('button',{name:'Yükseltmeyi onayla',exact:true}).click();
  await page.getByText('Seviye 2 / 10',{exact:true}).waitFor();
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Skill overflow');
  if(width===390)await page.screenshot({path:'docs/simsarlik-preview/native-skills-web-fixture-390.png',fullPage:true});
  await page.getByRole('button',{name:'inspection',exact:true}).click();
  await page.getByRole('button',{name:'Kapsamlı ekspertiz',exact:true}).click();
  await page.getByRole('button',{name:'İncelemeyi seç',exact:true}).click();
  await page.getByRole('button',{name:'Ücreti onayla ve başlat',exact:true}).click();
  await page.getByRole('button',{name:'Durumu kontrol et',exact:true}).click();
  await page.getByText('Örnek rapor',{exact:true}).waitFor();
  if(await page.getByText('Bilinmiyor',{exact:true}).count()<5)throw Error('Unknown facts presented as known');
  if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Report overflow');
  if(width===390)await page.screenshot({path:'docs/simsarlik-preview/native-inspection-web-fixture-390.png',fullPage:true});
  await page.getByRole('button',{name:'purchase',exact:true}).click();
  await page.getByRole('button',{name:'Satın almayı seç',exact:true}).click();
  await page.getByRole('button',{name:'Ödemeyi onayla',exact:true}).click();
  await page.getByText('Alınan araç: fixture-vehicle',{exact:true}).waitFor();
  checks++;
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {checks,isolatedFixture:true,nativeDeviceEvidence:false};
}
