import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
const host=document.getElementById('vehicle-3d');
if(host&&host.clientWidth){
 try{
 const scene=new THREE.Scene();scene.background=new THREE.Color('#e6e9e3');
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:false});renderer.setPixelRatio(Math.min(devicePixelRatio,2));host.prepend(renderer.domElement);
 const camera=new THREE.PerspectiveCamera(35,1,.01,1000);const controls=new OrbitControls(camera,renderer.domElement);controls.enablePan=false;controls.enableDamping=true;
 scene.add(new THREE.HemisphereLight(0xffffff,0x55594e,3));const light=new THREE.DirectionalLight(0xffffff,3);light.position.set(4,7,5);scene.add(light);
 new GLTFLoader().load('../../artifacts/model-review-2026-10-11/pejo-301-candidate.glb',g=>{const box=new THREE.Box3().setFromObject(g.scene);const center=box.getCenter(new THREE.Vector3());g.scene.position.sub(center);scene.add(g.scene);const size=box.getSize(new THREE.Vector3()).length();camera.position.set(size*.8,size*.35,size*.8);camera.near=size/1000;camera.far=size*100;camera.updateProjectionMatrix();controls.minDistance=size*.5;controls.maxDistance=size*2.5;controls.update();host.classList.add('ready');host.dataset.loaded='true';},undefined,e=>{host.querySelector('.model-status').textContent='3D model yüklenemedi. Yeniden açmayı dene.';host.dataset.error='true';console.error(e);});
 const resize=()=>{const w=host.clientWidth,h=host.clientHeight;renderer.setSize(w,h);camera.aspect=w/h;camera.updateProjectionMatrix();};new ResizeObserver(resize).observe(host);resize();renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera);});
 }catch(e){host.querySelector('.model-status').textContent='Bu tarayıcıda 3D görüntü açılamadı.';host.dataset.error='true';}
}
