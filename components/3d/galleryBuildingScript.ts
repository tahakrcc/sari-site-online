// Shared native showroom geometry: the private gallery and city district must render the same upgrades.
export const GALLERY_BUILDING_SCRIPT = `
function createGalleryBuilding(THREE, D) {
const scene = new THREE.Group();
// --- yardımcılar ---
function mat(color, rough, metal, opts){
  opts = opts || {};
  const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
  if (opts.emissive){ m.emissive = new THREE.Color(opts.emissive); m.emissiveIntensity = opts.ei || 1; }
  if (opts.transparent){ m.transparent = true; m.opacity = opts.opacity != null ? opts.opacity : 1; }
  return m;
}
function box(w,h,d,material){ return new THREE.Mesh(new THREE.BoxGeometry(w,h,d), material); }
function at(mesh,x,y,z){ mesh.position.set(x,y,z); return mesh; }
function textPlane(text, w, h, fontSize, color, bgc){
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = Math.round(1024*h/w);
  const ctx = cv.getContext('2d');
  if (bgc){ ctx.fillStyle = bgc; ctx.fillRect(0,0,cv.width,cv.height); }
  ctx.fillStyle = color; ctx.font = 'bold ' + Math.round(cv.height*0.5) + 'px Arial';
  ctx.textAlign='center'; ctx.textBaseline='middle';
  ctx.fillText(text, cv.width/2, cv.height/2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w,h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  return m;
}

const glassMat = () => { const m = new THREE.MeshPhysicalMaterial({ color:0xc6e2ff, transmission:0.9, roughness:0.05, metalness:0.4, clearcoat:1, ior:1.5, transparent:true }); return m; };
const wallMat = () => mat(0x1f2124, 0.8, 0.2);
const roofMat = () => mat(0x111214, 0.6, 0.5);
const pillarMat = () => mat(0x15171a, 0.7, 0.4);
const frameMat = () => mat(0x0a0b0c, 0.5, 0.8);

// --- showroom (tier boyutları) ---
const TIERS = { 1:{w:12,h:3.5,d:6,cols:3,second:false}, 2:{w:18,h:4,d:8,cols:4,second:false}, 3:{w:24,h:6,d:10,cols:6,second:true} };
const T = TIERS[D.tier] || TIERS[1];
const w=T.w,h=T.h,d=T.d,cols=T.cols; const w2=w/2,h2=h/2,d2=d/2; const cust=D.cust||[];

// zemin


// bina grubu: dış -5, showroom -d/2
const building = new THREE.Group(); building.position.z = -5; scene.add(building);
const sr = new THREE.Group(); sr.position.z = -d/2; building.add(sr);

sr.add(at(box(w,0.02,d, mat(0xc0c5ce,0.2,0.1)), 0,0.01,0));
sr.add(at(box(w,h,0.5, wallMat()), 0,h2,-d2));
sr.add(at(box(0.5,h,d, wallMat()), -w2,h2,0));
sr.add(at(box(0.5,h,d, wallMat()), w2,h2,0));
sr.add(at(box(w+1,0.5,d+1, roofMat()), 0,h,0));
sr.add(at(box(w+1,0.5,3, roofMat()), 0,h,d2+1.5));
sr.add(at(box(0.8,h,0.8, pillarMat()), -w2,h2,d2));
sr.add(at(box(0.8,h,0.8, pillarMat()), w2,h2,d2));
sr.add(at(box(w-0.5,h-0.2,0.1, glassMat()), 0,h2,d2-0.2));
sr.add(at(box(w,0.15,0.2, frameMat()), 0,0.2,d2-0.2));
if (T.second) sr.add(at(box(w,0.3,0.2, frameMat()), 0,h/2,d2-0.2));
sr.add(at(box(w,0.2,0.2, frameMat()), 0,h-0.2,d2-0.2));
for (let i=0;i<cols-1;i++) sr.add(at(box(0.15,h,0.2, frameMat()), -w2+(i+1)*(w/cols),h2,d2-0.2));
// resepsiyon
const desk = box(3,1,0.8, mat(0x3d2b1f,0.8,0.1)); desk.position.set(0,0.5,-d2+2); sr.add(desk);
// tabela arka plaka + isim
sr.add(at(box(w*0.4,1.2,0.2, mat(0x111111,0.8,0.1)), 0,h+0.8,d2+1.6));
const sign = textPlane(D.name.toUpperCase(), Math.min(w*0.4,10), 1.0, 0, '#ffffff', null);
sign.position.set(0,h+0.8,d2+1.75); sr.add(sign);
// iç ışıklar
const pl1 = new THREE.PointLight(0xfff8e7, 2.2, d*1.5); pl1.position.set(0,h-1,-d2/2); sr.add(pl1);

// --- yükseltme eklentileri ---
if (cust.includes('luxury-interior')){
  const carpet = box(w*0.72,0.05,d*0.58, mat(0x8B6B45,0.62,0)); carpet.position.set(0,0.035,-0.4); sr.add(carpet);
  [-1,1].forEach(s=>{ const sofa=box(2.1,0.7,0.9, mat(0xD4B15E,0.7,0)); sofa.position.set(s*w*0.28,0.42,-d2+2.4); sr.add(sofa); });
}
if (cust.includes('flag-pair')){
  [-1,1].forEach(s=>{
    const g = new THREE.Group(); g.position.set(s*(w2+2),0,d2+2);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08,0.1,h*1.5,16), mat(0x888888,0.2,0.9));
    pole.position.y=h*0.75; g.add(pole);
    const flag = box(0.05,3.2,1.0, mat(0x1a1c1e,0.8,0.1)); flag.position.set(0,h*1.5-1.6,0.5); g.add(flag);
    const ft = textPlane(D.name, 1.0, 3.0, 0, '#ffffff', null); ft.rotation.y = Math.PI/2; ft.position.set(0.04,h*1.5-1.6,0.5); g.add(ft);
    sr.add(g);
  });
}
if (cust.includes('roof-flag')){
  const g = new THREE.Group(); g.position.set(0,h+0.4,-d2*0.2);
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06,0.08,3.2,12), mat(0xA9ADB2,0.3,0.85)); pole.position.y=1.6; g.add(pole);
  const banner = box(1.7,0.9,0.05, mat(0xFFD329,0.55,0.1)); banner.position.set(0.85,2.65,0); g.add(banner);
  const mt = textPlane(D.mono, 1.5,0.8, 0, '#111214', null); mt.position.set(0.85,2.65,0.031); g.add(mt);
  sr.add(g);
}
if (cust.includes('annex')){
  const g = new THREE.Group(); g.position.set(w2+4.4,0,-0.4);
  g.add(at(box(6.2,2.7,d*0.72, mat(0x202328,0.65,0.1)), 0,1.35,0));
  g.add(at(box(5.55,2.25,0.08, glassMat()), 0,1.35,d*0.36+0.03));
  g.add(at(box(6.5,0.25,d*0.78, roofMat()), 0,2.85,0));
  sr.add(g);
}


// Keep additions inside the street parcel; never move the vehicle tap targets.
const expansionLevel = kind => Number((cust.find(id=>id.startsWith('expansion-'+kind+'-'))||'').split('-').pop())||0;
const storageLevel=expansionLevel('inventory'), salesLevel=expansionLevel('listings'), consignmentLevel=expansionLevel('consignment');
if(storageLevel){
  const depth=1.5+storageLevel*.65;
  sr.add(at(box(w*.7,2.5,depth,wallMat()),0,1.25,-d2-depth/2));
  sr.add(at(box(w*.7+.25,.18,depth+.2,roofMat()),0,2.6,-d2-depth/2));
}
if(salesLevel){
  const canopy=at(box(w,.14,1.5+salesLevel*.5,roofMat()),0,3.1,d2+1);
  sr.add(canopy);
  for(const x of [-w2+.2,w2-.2])sr.add(at(box(.15,3, .15,pillarMat()),x,1.5,d2+1.5));
}
if(consignmentLevel){
  const width=3+consignmentLevel;
  scene.add(at(box(width,.05,3,mat(0xaeb5bb,.8,.1)),-w2*.5,0.03,0));
  for(let i=0;i<=consignmentLevel;i++)scene.add(at(box(.05,.06,2.8,mat(0xffffff,.8,0)),-w2*.5-width/2+i*width/consignmentLevel,.07,0));
}
return scene;
}
`;
