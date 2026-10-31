// Builds on the preserved review UI; all building assembly comes from the shared renderer.
import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
import assert from 'node:assert/strict';
const out='models-dist/gallery-building/review';
await build({entryPoints:['components/3d/modularGalleryScene.ts'],outfile:out+'/renderer.js',bundle:true,format:'esm',external:['three']});
const manifest=JSON.parse(await readFile('models-dist/gallery-building/v2/manifest.json','utf8'));
await build({entryPoints:['scripts/gallery-review-environment.mjs'],outfile:out+'/environment.js',bundle:true,format:'esm',external:['three']});
let html=await readFile(out+'/index.html','utf8');
html=html.replace("import {galleryBuildingScene} from './scene.js';", "import {addGalleryEnvironment} from './environment.js';\nimport {galleryBuildingScene} from './scene.js';");
html=html.replace("scene.add(ground);", "ground.geometry.dispose();ground.material.dispose();addGalleryEnvironment(scene,renderer,sun);");
html=html.replace("model=buildingController.root;scene.add(model);", "model=buildingController.root;scene.add(model);");

function region(start,end,content){const a=html.indexOf(start),b=html.indexOf(end,a);assert(a>=0&&b>a,`Missing region ${start}`);html=html.slice(0,a)+content+html.slice(b);}
html=html.replace("import {galleryBuildingScene} from './scene.js';","import {galleryBuildingScene} from './scene.js';\nimport {createModularGalleryScene} from './renderer.js';\nlet buildingController=null;");
html=html.replace("const optimized=new URLSearchParams(location.search).get('quality')!=='original';","const optimized=true;");
region('const files=', 'function scenePlan()', `const files=${JSON.stringify(Object.fromEntries(manifest.assets.map(a=>[a.id,'../v2/'+a.file])))};\nfunction asset(id){return files[id]}\n`);
region('function rebuildRoof(){','const displayCars=', 'function rebuildRoof(){}\n');
html=html.replace('function updateLayout(){','function updateLayout(){if(buildingController)buildingController.update({floorCount,ownedCustomizationIds:annex.checked?[\'annex\']:[],equippedCustomizationIds:annex.checked?[\'annex\']:[],garageOwned:storage.checked});');
region("new GLTFLoader().load(asset('roof')",'const annex=document',`Promise.all(['ground','upper','roof'].map(id=>new GLTFLoader().loadAsync(asset(id)))).then(([ground,upper,roof])=>{
 buildingController=createModularGalleryScene({ground:ground.scene,upper:upper.scene,roof:roof.scene});
 model=buildingController.root;scene.add(model);model.traverse(o=>{if(o.isMesh){const mats=Array.isArray(o.material)?o.material:[o.material];const glass=mats.some(m=>m?.transparent||m?.transmission>0);o.castShadow=!glass;o.receiveShadow=!glass}});
 const anchor=ground.scene.getObjectByName('SIGN_TEXT_ANCHOR');
 sign=new T.Mesh(new T.PlaneGeometry(11.5,1.4375),new T.MeshBasicMaterial({transparent:true,depthWrite:false}));
 sign.position.copy(anchor.getWorldPosition(new T.Vector3()));sign.position.z+=.02;scene.add(sign);
 applyModules();setFloors(floorCount);pose('angle');label();status.textContent='Modüler paket hazır';status.dataset.ready='true';
}).catch(e=>{status.textContent='Paket yüklenemedi';console.error(e)});
`);
html=html.replace('<a href="?quality=original">','<a href="index.html?quality=original">').replace('<a href="?quality=2048">','<a href="index.html?quality=2048">');
html=html.replace('Paket karşılaştırması · Yayınlanmadı','Ortak sahne · 16,3 MB · Yayınlanmadı');
await writeFile(out+'/modular.html',html);
console.log('http://127.0.0.1:4623/review/modular.html');
