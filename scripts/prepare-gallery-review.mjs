// Separate local review; never modifies the original preview or production assets.
import { readFile, writeFile, cp, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
const source = resolve(process.argv[2] ?? '/Users/tk/Downloads/galeri-moduler-v1/preview');
const output = resolve('models-dist/gallery-building/review');
await mkdir(output, { recursive: true });
for (const name of ['vendor', 'floors.mjs', 'modules.mjs', 'prestige.mjs', 'depo-araci.glb']) await cp(join(source, name), join(output, name), { recursive: true });
await build({ entryPoints: ['shared/galleryBuildingScene.ts'], outfile: join(output, 'scene.js'), bundle: true, format: 'esm' });
const manifest = JSON.parse(await readFile('models-dist/gallery-building/v1/manifest.json', 'utf8'));
let html = await readFile(join(source, 'index.html'), 'utf8');
function replace(from, to) { assert(html.includes(from), `Preview changed: ${from.slice(0, 80)}`); html = html.replace(from, to); }
replace('<script type="module">', `<script type="module">\nimport {galleryBuildingScene} from './scene.js';\nconst optimized=new URLSearchParams(location.search).get('quality')!=='original';\nconst files=${JSON.stringify(Object.fromEntries(manifest.assets.map(a => [a.id, '../v1/'+a.file])))};\nfunction asset(id){return optimized?'../review-2048/'+id+'.glb':files[id]}\nfunction scenePlan(){return galleryBuildingScene({floorCount,ownedCustomizationIds:annex.checked?['annex']:[],equippedCustomizationIds:annex.checked?['annex']:[],garageOwned:storage.checked})}\n`);
replace("'./galeri.glb?v=prestige1'", "asset('ground')");
replace("'./ust-kat.glb?v=facade2'", "asset('upper')");
replace("'./roof-details.glb'", "asset('roof')");
replace("function footprint(){const left=annex.checked?(storage.checked?-16:-8.54):.63;return{center:(left+15.13)/2,width:15.13-left};}", "function footprint(){return scenePlan().bounds;}");
replace("const x=large?center:7.8;const sx=large?Math.max(1,width*.88/13.6):1;const sy=large?1.45:1;const y=5.8+(floorCount-1)*FLOOR_HEIGHT;", "const spec=scenePlan().sign;const x=spec.centerX,sx=spec.scaleX,sy=spec.scaleY,y=spec.y;");
replace("const sections=[[.63,15.13,-7.94,6.56]];if(annex.checked)sections.push([-8.54,.63,-7.94,6.56]);if(annex.checked&&storage.checked)sections.push([-16,-8.54,-7.06,5.88]);", "const sections=scenePlan().activeSections.map(s=>[s.x0,s.x1,s.z0,s.z1]);");
replace('<h2>Bina yüksekliği</h2>', '<p><a href="?quality=original">Tam boy paket</a> · <a href="?quality=2048">Küçültülmüş paket</a></p><h2>Bina yüksekliği</h2>');
replace("status.textContent='3D model hazır'", "status.textContent=optimized?'Küçültülmüş paket hazır':'Tam boy paket hazır'");
replace('3D hazırlık · 01', 'Paket karşılaştırması · Yayınlanmadı');
await writeFile(join(output, 'index.html'), html);
console.log(output);
