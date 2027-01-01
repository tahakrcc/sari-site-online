async page => {
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const cases=[['hurried','Emre'],['attached','Kemal'],['experienced','Murat'],['skeptical','Selim'],['talkative','Hasan'],['stubborn','Orhan']];
 let checks=0;
 for(const width of [390,1280]) {
  await page.setViewportSize({width,height:900});
  await page.goto('http://127.0.0.1:5204/tests/brokerage.html');
  for(const [personality,name] of cases) {
   await page.getByLabel('Kişilik şablonu',{exact:false}).selectOption(personality);
   await page.getByLabel('İçerik anahtarı',{exact:false}).fill(`test-${personality}`);
   await page.getByRole('button',{name:'Taslak oluştur',exact:true}).click();
   await page.waitForFunction(expected=>Array.from(document.querySelectorAll('label')).some(label=>label.textContent.includes('Satıcı adı')&&label.querySelector('input')?.value===expected),name);
   if(await page.getByLabel('Kişilik',{exact:true}).inputValue()!==personality)throw Error('Wrong personality');
   await page.getByLabel('Ekspertiz izni',{exact:false}).selectOption('soft_refusal');
   if(await page.getByLabel('Konuşma yaklaşımı',{exact:true}).count()!==12)throw Error('Missing approach controls');
   if(await page.getByLabel('Doğrulanmış bulgu koşulu',{exact:true}).count()!==12)throw Error('Missing fact controls');
   if(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth))throw Error('Overflow');
   checks++;
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 return {checks,errors,isolatedFixture:true,liveWrites:false};
}
