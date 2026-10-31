import { ENVIRONMENT_MAP_SCRIPT } from './environmentMapScript';
import { MODULAR_GALLERY_SCRIPT } from './generated/modularGalleryScript';
import { galleryVisualPackage, galleryVisualState } from '@/shared/galleryVisual';
import type { GalleryBuildingState } from '@/shared/galleryBuilding';
import { safeInlineJson } from './webViewSecurity';
import { GALLERY_ENGINE_SCRIPT } from './generated/webViewVendorScripts';
import { GALLERY_CAR_HEADING } from '@/data/catalog';
import { DEFAULT_VEHICLE_FOOTPRINT, DEFAULT_VEHICLE_MAX_HEIGHT, VEHICLE_CATEGORY_FOOTPRINT, VEHICLE_CATEGORY_MAX_HEIGHT } from '@/shared/vehicleFootprint';
export type DistrictGallery = GalleryBuildingState & { ownerId: string; name: string; logoText: string; tier: number; theme?: string; equippedCustomizationIds?: string[] };
export type DistrictCar = { index: number; id: string; name: string; category?: string; url?: string };
export type DistrictView = { x: number; zoom: number };
export function galleryDistrictHtml(galleries: DistrictGallery[]) {
  const data = safeInlineJson(galleries.slice(0, 1));
  return `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline'; img-src data: blob: https: http://127.0.0.1:*; connect-src https: blob: data: http://127.0.0.1:*; worker-src blob:"><style>html,body{margin:0;height:100%;overflow:hidden;background:#f5f5f5;touch-action:none}canvas{display:block}</style><script>${GALLERY_ENGINE_SCRIPT}</script><script>${MODULAR_GALLERY_SCRIPT}</script></head><body><script>
let D=${data};const buildingPackage=${safeInlineJson(galleryVisualPackage())};const categoryFootprints=${safeInlineJson(VEHICLE_CATEGORY_FOOTPRINT)};const categoryMaxHeights=${safeInlineJson(VEHICLE_CATEGORY_MAX_HEIGHT)};let states=${safeInlineJson(galleries.slice(0,1).map(g => galleryVisualState(g,g.equippedCustomizationIds)))};
function post(type,index,extra){window.ReactNativeWebView?.postMessage(JSON.stringify({type,index,...extra}));}
try {
const T=window.__SA_THREE__, scene=new T.Scene();scene.background=new T.Color('#f5f5f5');scene.fog=new T.Fog('#f5f5f5',80,180);
const renderer=new T.WebGLRenderer({antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(innerWidth,innerHeight);renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;document.body.appendChild(renderer.domElement);
${ENVIRONMENT_MAP_SCRIPT}
scene.environment=createEnvironmentMap(T,window.__SA_RoomEnvironment__,renderer);
const camera=new T.PerspectiveCamera(42,innerWidth/innerHeight,.1,240);scene.add(new T.HemisphereLight(0xffffff,0x939a9d,1.2));const sun=new T.DirectionalLight(0xfff5e5,2);sun.position.set(-4,12,10);scene.add(sun);
const targets=[];
function box(parent,x,y,z,w,h,d,material){const mesh=new T.Mesh(new T.BoxGeometry(w,h,d),material);mesh.position.set(x,y,z);parent.add(mesh);return mesh;}
const buildingControllers=[],buildingPlans=[];let closed=false;
const buildingResources=__SA_MODULAR__.createModularGalleryResourceCache();
let environment=__SA_MODULAR__.addGalleryEnvironment(scene,renderer,sun);
environment.scale.setScalar(.5);environment.position.set(-3.9,0,-3.5);
async function loadBuildings(){
 try {
  for(let i=0;i<D.length;i++){
   const result=await __SA_MODULAR__.loadModularGallery(new window.__SA_GLTFLoader__(),buildingPackage.assets,buildingPackage.resources,states[i],D[i].name,buildingResources);
   if(closed){result.dispose();return;}
   buildingControllers.push(result);buildingPlans[i]=result.plan;
   const group=result.root;group.scale.setScalar(.5);group.position.set(i*20-3.9,0,-3.5);scene.add(group);
   group.traverse(o=>{if(o.isMesh){o.userData.index=i;targets.push(o);}});request();
  }
  if(!closed)post('ready',0);
 }catch(e){if(!closed)post('error',0);}
}
window.addEventListener('pagehide',()=>{closed=true;buildingControllers.forEach(c=>c.dispose());if(travel?.result)travel.result.dispose();buildingResources.dispose();if(frame!==null)cancelAnimationFrame(frame);scene.traverse(o=>{if(o.geometry)o.geometry.dispose();});renderer.dispose();});
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
let index=0,x=0,targetX=0,zoom=1,targetZoom=1,frame=null,travel=null,visiting=false,pendingCars=null;
function request(){if(frame===null&&!document.hidden)frame=requestAnimationFrame(draw);}
function report(){post('view',index,{x:targetX,zoom:targetZoom});}
function draw(now){frame=null;zoom+=(targetZoom-zoom)*.18;const bounds=buildingPlans[index]?.bounds;
 if(travel){const t=travel.readyAt===null?Math.min(.28,clamp((now-travel.started)/450,0,1)*.28):.28+clamp((now-travel.readyAt)/650,0,1)*.72;
  const p=t*t*(3-2*t),arc=Math.sin(Math.PI*t),to=travel.plan?.bounds;
  const offset=(bounds?bounds.center*.5-3.9:0)*(1-p)+(to?to.center*.5-3.9:0)*p;
  const distance=Math.max(17,Math.max(18,(bounds?.width||0)*.65)/(2*Math.tan(Math.PI*42/360)*camera.aspect));
  const nextDistance=Math.max(17,Math.max(18,(to?.width||0)*.65)/(2*Math.tan(Math.PI*42/360)*camera.aspect));
  const cameraX=travel.direction*20*p+offset;
  const height=(((states[index]?.floorCount||1)*1.7+5)*(1-p)+((travel.state.floorCount||1)*1.7+5)*p+arc*1.8)*zoom;
  camera.position.set(cameraX+3,height,(distance*(1-p)+nextDistance*p+arc*2.5)*zoom);
  camera.lookAt(cameraX,((states[index]?.floorCount||1)*1.5)*(1-p)+((travel.state.floorCount||1)*1.5)*p,-1);
  renderer.render(scene,camera);
  if(t<1){if(travel.readyAt!==null||t<.28)request();return;}
  const old=buildingControllers[0];scene.remove(old.root);old.dispose();scene.remove(environment);
  environment=travel.environment;environment.position.x=-3.9;
  travel.result.root.position.x=-3.9;buildingControllers[0]=travel.result;buildingPlans[0]=travel.plan;
  targets.length=0;travel.result.root.traverse(o=>{if(o.isMesh){o.userData.index=0;targets.push(o);}});
  D=[travel.gallery];states=[travel.state];travel=null;x=targetX=0;visiting=false;wanted=[];
  for(const [id,entry] of cars){if(entry.model){scene.remove(entry.model);dispose(entry.model);}cars.delete(id);}
  if(pendingCars){const list=pendingCars;pendingCars=null;window.updateCars(list);}request();post('arrived',0,{ownerId:D[0].ownerId});return;
 }
 x+=(targetX-x)*.18;const centerX=x+(bounds?bounds.center*.5-3.9:0);const distance=Math.max(17,Math.max(18,(bounds?.width||0)*.65)/(2*Math.tan(Math.PI*42/360)*camera.aspect));camera.position.set(centerX+3,((states[index]?.floorCount||1)*1.7+5)*zoom,distance*zoom);camera.lookAt(centerX,(states[index]?.floorCount||1)*1.5,-1);renderer.render(scene,camera);if(Math.abs(x-targetX)>.005||Math.abs(zoom-targetZoom)>.002)request();}
window.visitGallery=async function(gallery,state,direction,reduced){if(visiting||!gallery||!state)return;visiting=true;
 const sign=direction<0?-1:1,nextEnvironment=environment.clone(true);nextEnvironment.position.x+=sign*20;scene.add(nextEnvironment);
 travel={gallery,state,direction:sign,result:null,plan:null,environment:nextEnvironment,started:performance.now(),readyAt:null};
 if(!reduced)request();
 try {const result=await __SA_MODULAR__.loadModularGallery(new window.__SA_GLTFLoader__(),buildingPackage.assets,buildingPackage.resources,state,gallery.name,buildingResources);
  if(closed){result.dispose();return;}
  result.root.scale.setScalar(.5);result.root.position.set(sign*20-3.9,0,-3.5);scene.add(result.root);
  travel.result=result;travel.plan=result.plan;travel.readyAt=reduced?performance.now()-650:performance.now();request();
 }catch(e){scene.remove(nextEnvironment);travel=null;visiting=false;request();post('error',0);}
};
window.selectGallery=function(n){index=clamp(n,0,D.length-1);targetX=index*20;request();report();};
window.restoreView=function(v){if(!v||!Number.isFinite(v.x)||!Number.isFinite(v.zoom))return;targetX=x=clamp(v.x,-5,Math.max(0,(D.length-1)*20)+5);targetZoom=zoom=clamp(v.zoom,.55,1.8);index=clamp(Math.round(x/20),0,D.length-1);post('focus',index);request();};
const cars=new Map(), loader=new window.__SA_GLTFLoader__();let wanted=[];let loading=0;
function reportCarErrors(){post('carErrors',0,{cars:wanted.filter(c=>cars.get(c.id)?.failed&&cars.get(c.id)?.url===c.url).map(c=>({id:c.id,index:c.index,url:c.url}))});}
function dispose(model){model.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material){const materials=Array.isArray(o.material)?o.material:[o.material];materials.forEach(m=>{Object.values(m).forEach(v=>{if(v&&v.isTexture)v.dispose();});m.dispose();});}});}
function pump(){if(closed||document.hidden)return;const next=wanted.find(c=>c.url&&!cars.has(c.id));if(!next||loading>=2)return;const entry={url:next.url,model:null,offset:0};cars.set(next.id,entry);loading++;
loader.load(next.url,gltf=>{loading--;const current=wanted.find(c=>c.id===next.id&&c.url===next.url);if(closed||!current||cars.get(next.id)!==entry){dispose(gltf.scene);pump();return;}
const model=gltf.scene;let b=new T.Box3().setFromObject(model),size=b.getSize(new T.Vector3());model.rotation.y=(size.z>size.x?Math.PI/2:0)+${GALLERY_CAR_HEADING};model.updateMatrixWorld(true);b=new T.Box3().setFromObject(model);size=b.getSize(new T.Vector3());const siblings=wanted.filter(c=>c.index===current.index),slot=siblings.findIndex(c=>c.id===current.id);const categoryFootprint=categoryFootprints[current.category]||${DEFAULT_VEHICLE_FOOTPRINT};const targetFootprint=Math.min(2.2*categoryFootprint/${DEFAULT_VEHICLE_FOOTPRINT},siblings.length>1?2.65:3.5);const maxHeight=categoryMaxHeights[current.category]||${DEFAULT_VEHICLE_MAX_HEIGHT};const center=b.getCenter(new T.Vector3()),scale=Math.min(targetFootprint/(Math.max(size.x,size.z)||1),maxHeight/(size.y||1));model.scale.setScalar(scale);model.position.set(current.index*20+(slot-(siblings.length-1)/2)*2.5-.15-center.x*scale,-b.min.y*scale,2-center.z*scale);model.traverse(o=>{if(o.isMesh){o.userData.index=current.index;o.userData.vehicleId=current.id;}});entry.offset=-center.x*scale;entry.model=model;scene.add(model);request();pump();},undefined,()=>{loading--;if(!closed&&cars.get(next.id)===entry&&wanted.some(c=>c.id===next.id&&c.url===next.url)){entry.failed=true;reportCarErrors();}pump();});pump();}
window.updateCars=function(list){if(visiting){pendingCars=list;return;}wanted=list.filter(c=>D[c.index]).slice(0,9);for(const [id,entry]of cars){if(!wanted.some(c=>c.id===id&&c.url===entry.url)){if(entry.model){scene.remove(entry.model);dispose(entry.model);}cars.delete(id);}}for(const c of wanted){const entry=cars.get(c.id);if(entry?.model){const siblings=wanted.filter(v=>v.index===c.index);entry.model.traverse(o=>{if(o.isMesh)o.userData.index=c.index;});entry.model.position.x=c.index*20+(siblings.findIndex(v=>v.id===c.id)-(siblings.length-1)/2)*2.5-.15+entry.offset;}}reportCarErrors();pump();request();};
window.retryCars=function(){for(const [id,entry]of cars){if(entry.failed)cars.delete(id);}reportCarErrors();pump();};
window.addEventListener('online',()=>window.retryCars());
const points=new Map();let start=null,last=null,pinch=null,moved=false;
const el=renderer.domElement;
function distance(){const p=[...points.values()];return Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y);}
el.addEventListener('pointerdown',e=>{if(visiting)return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});el.setPointerCapture(e.pointerId);if(points.size===1){start=last={x:e.clientX,y:e.clientY};moved=false;}else{moved=true;pinch=distance();}});
el.addEventListener('pointermove',e=>{if(!points.has(e.pointerId))return;points.set(e.pointerId,{x:e.clientX,y:e.clientY});if(points.size>=2){const d=distance();if(pinch&&d)targetZoom=clamp(targetZoom*pinch/d,.55,1.8);pinch=d;moved=true;}else if(last){const dx=e.clientX-last.x;if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>8)moved=true;const span=2*camera.position.z*Math.tan(Math.PI*42/360)*camera.aspect;targetX=clamp(targetX-dx/innerWidth*span,-5,Math.max(0,(D.length-1)*20)+5);last={x:e.clientX,y:e.clientY};}const next=clamp(Math.round(targetX/20),0,D.length-1);if(next!==index){index=next;post('focus',index);}request();});
el.addEventListener('pointerup',e=>{points.delete(e.pointerId);pinch=null;if(points.size){last=[...points.values()][0];moved=true;return;}report();if(moved||!start){start=null;return;}start=null;const ray=new T.Raycaster();ray.setFromCamera(new T.Vector2(e.clientX/innerWidth*2-1,-e.clientY/innerHeight*2+1),camera);const carTargets=[...cars.values()].flatMap(c=>c.model?[c.model]:[]);const hit=ray.intersectObjects([...carTargets,...targets],true)[0];if(hit){const vehicleId=hit.object.userData.vehicleId;post(vehicleId?'vehicle':'open',hit.object.userData.index,{vehicleId});}});
el.addEventListener('pointercancel',e=>{points.delete(e.pointerId);start=null;last=null;pinch=null;moved=true;report();});
el.addEventListener('wheel',e=>{e.preventDefault();targetZoom=clamp(targetZoom*Math.exp(e.deltaY*.001),.55,1.8);request();report();},{passive:false});
window.addEventListener('resize',()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();request();});document.addEventListener('visibilitychange',()=>{if(document.hidden){if(frame!==null)cancelAnimationFrame(frame);frame=null;}else{request();pump();}});request();void loadBuildings();
}catch(e){post('error',0);}
</script></body></html>`;
}
