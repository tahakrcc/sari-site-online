import { loadSceneImage } from './image-loader.js';
const stage = document.querySelector('#stage'), status = document.querySelector('#status');
const buttons = [...document.querySelectorAll('[data-expression]')];
let cache = new Map(), seller = 'murat', generation = 0;
const sellers = {
 murat: {name:'Murat', background:'bg01-sanayi-v1', scene:'murat'},
 emre: {name:'Emre', background:'bg06-otopark-v1', scene:'apartman-b'},
 kemal: {name:'Kemal', background:'bg02-apartman-v1', scene:'apartman-a'},
 selim: {name:'Selim', background:'bg05-kucuk-galeri-v1', scene:'kucuk-galeri'},
 hasan: {name:'Hasan', background:'bg03-ciftlik-v1', scene:'ciftlik'},
 orhan: {name:'Orhan', background:'bg04-oto-pazari-v1', scene:'oto-pazari'},
};
const versions = {pleased:'v2',skeptical:'v2'};
let request = 0, backdrop = '';
const captions = {neutral:'Hoş geldin. Aracı birlikte inceleyelim.',pleased:'Bu teklif üzerinde konuşabiliriz.',skeptical:'Teklifini biraz daha değerlendirmeni isterim.',angry:'Bu tutarda anlaşmamız mümkün değil.', 'deal-ready':'Bu tutarda anlaşabiliriz. Son karar senin.'};
function expressionImage(key) {
 const currentCache = cache, currentGeneration = generation;
 const version = seller === 'murat' ? versions[key] || 'v1' : 'v1';
 if (!currentCache.has(key)) currentCache.set(key, loadSceneImage(`../../assets/images/brokerage/characters/${seller}/${key}-${version}.png`).then(image => {
  image.alt = ''; image.dataset.expression = key;
  if (currentGeneration === generation) stage.append(image);
  return image;
 }).catch(error => {currentCache.delete(key); throw error;}));
 return currentCache.get(key);
}
async function selectExpression(key) {
 const current = ++request;
 status.textContent = 'İfade yükleniyor…';
 stage.setAttribute('aria-busy', 'true');
 try {
  const image = await expressionImage(key);
  if (current !== request) return;
  stage.querySelectorAll('img').forEach(node => node.classList.toggle('active', node === image));
  buttons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.expression === key)));
  stage.dataset.expression = key;
  stage.dataset.seller = seller;
  document.querySelector('#caption').textContent = captions[key];
  status.textContent = 'İfade hazır. Poz ve kenar tutarlılığı kontrol ediliyor.';
 } catch {
  if (current === request) status.textContent = stage.dataset.expression
   ? 'İfade yüklenemedi; önceki ifade korunuyor. Yeniden deneyebilirsin.'
   : 'Karakter yüklenemedi. Nötr düğmesine basarak yeniden deneyebilirsin.';
 } finally {
  if (current === request) stage.setAttribute('aria-busy', 'false');
 }
}
buttons.forEach(button => button.onclick = () => selectExpression(button.dataset.expression));
function setBackdrop() {
 const value = document.querySelector('#backdrop').value;
 stage.style.backgroundImage = value === 'scene' && backdrop ? `url("${backdrop}")` : 'none';
 stage.style.backgroundColor = value === 'dark' ? '#17231e' : '#f4f2e9';
}
document.querySelector('#backdrop').onchange = setBackdrop;
function selectSeller(id) {
 seller = Object.hasOwn(sellers, id) ? id : 'murat';
 document.querySelector('#seller').value = seller;
 const current = ++generation;
 request++;
 cache = new Map();
 stage.querySelectorAll('img').forEach(image => image.remove());
 delete stage.dataset.expression;
 delete stage.dataset.seller;
 delete stage.dataset.backgroundFailed;
 backdrop = ''; setBackdrop();
 buttons.forEach(button => button.setAttribute('aria-pressed', 'false'));
 document.querySelector('h1').textContent = `${sellers[seller].name} · İfade kontrolü`;
 document.title = document.querySelector('h1').textContent;
 document.querySelector('#caption').textContent = 'Karakter hazırlanıyor…';
 document.querySelector('main > a').href = `./?screen=gorusme&scene=${sellers[seller].scene}`;
 loadSceneImage(`../../assets/images/brokerage/backgrounds/${sellers[seller].background}.png`).then(image => {
  if (current !== generation) return;
  backdrop = image.src; setBackdrop();
 }).catch(async () => {
  if (current !== generation) return;
  stage.dataset.backgroundFailed = 'true';
  try {
   const image = await loadSceneImage('../../assets/images/brokerage/backgrounds/fallback-v1.png');
   if (current === generation) {backdrop = image.src; setBackdrop();}
  } catch { /* Solid background remains usable if the fallback also fails. */ }
 });
 selectExpression('neutral');
}
document.querySelector('#seller').onchange = event => selectSeller(event.target.value);
selectSeller(new URLSearchParams(location.search).get('seller'));
