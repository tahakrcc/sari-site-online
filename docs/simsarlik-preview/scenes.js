// Design-only scene selection. Never selects a real player's seller or vehicle.
import { loadSceneImage } from './image-loader.js';
const scenes = [
 ['murat','Murat','Sanayi','npc-sanayi-v2.png'],
 ['villa-a','Levent','Villa','../../assets/images/brokerage/scenes/villa-owner-v1.png'],
 ['villa-b','Bora','Villa','../../assets/images/brokerage/scenes/villa-owner-b-v1.png'],
 ['galeri-a','Kerem','Premium galeri','../../assets/images/brokerage/scenes/premium-dealer-v1.png'],
 ['galeri-b','Cem','Premium galeri','../../assets/images/brokerage/scenes/premium-dealer-b-v1.png'],
 ['apartman-a','Kemal','Apartman önü','../../assets/images/brokerage/scenes/apartment-owner-v1.png'],
 ['apartman-b','Emre','Apartman önü','../../assets/images/brokerage/scenes/apartment-owner-b-v1.png'],
 ['otopark','Okan','Otopark','../../assets/images/brokerage/scenes/parking-owner-v1.png'],
 ['ciftlik','Hasan','Köy / çiftlik','../../assets/images/brokerage/scenes/farm-owner-v1.png'],
 ['kucuk-galeri','Selim','Küçük galeri','../../assets/images/brokerage/scenes/small-dealer-v1.png'],
 ['oto-pazari','Orhan','Oto pazarı','../../assets/images/brokerage/scenes/market-owner-v1.png'],
];
const requested = new URLSearchParams(location.search).get('scene');
const scene = scenes.find(row => row[0] === requested) ?? scenes[0];
const root = document.querySelector('#gorusme');
if (root) {
 const [id, name, place, path] = scene;
 const phone = root.querySelector('.phone');
 phone.style.backgroundImage = 'none';
 phone.style.backgroundColor = '#36413c';
 const state = document.createElement('span');
 state.className = 'scene-state'; state.setAttribute('role','status');
 state.textContent = 'Sahne yükleniyor…'; root.querySelector('.talk-top').append(state);
 loadSceneImage(path).then(image => {
  phone.style.backgroundImage = `url("${image.src}")`; state.textContent = ''; root.dataset.sceneReady = 'loaded';
  root.dataset.sceneFormat = image.src.endsWith('.webp') ? 'webp' : 'png';
 }).catch(() => {state.textContent = 'Görsel yüklenemedi. Görüşmeye devam edebilirsin.'; root.dataset.sceneReady = 'fallback';});
 root.querySelector('.head h2').textContent = `${name} ile görüşme`;
 root.querySelector('.npc-bubble b').textContent = `${name} · ${place}`;
 root.querySelectorAll('.chat-log b').forEach(b => {if(b.textContent === 'Murat: ') b.textContent = `${name}: `;});
 root.dataset.sellerName = name;
 const label = document.createElement('label'); label.className = 'scene-picker';
 label.append(document.createTextNode('Tasarım sahnesi '));
 const select = document.createElement('select'); select.setAttribute('aria-label','Önizleme satıcısı ve mekânı');
 for (const [key,person,location] of scenes) {const option = document.createElement('option'); option.value=key; option.textContent=`${person} · ${location}`; select.append(option);}
 select.value=id;
 select.onchange=()=>{const url=new URL(location.href); url.searchParams.set('screen','gorusme'); url.searchParams.set('scene',select.value); location.assign(url);};
 label.append(select); root.querySelector('.talk-top').prepend(label);
 const note = root.querySelector('.preview-marker');
 note.textContent = 'SAHNE ÖNİZLEMESİ · ARAÇ/FİYAT ORTAK ÖRNEK';
 for (const a of document.querySelectorAll('a[href^="?screen="]')) {const url=new URL(a.href); url.searchParams.set('scene',id); a.href=url.href;}
}
