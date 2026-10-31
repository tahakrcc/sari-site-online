// Non-destructive format conversion; original dimensions and PNGs are retained.
const sharp = require('sharp');
const fs = require('node:fs/promises');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
async function main() {
 const sceneDir = 'assets/images/brokerage/scenes';
 const files = [
  'docs/simsarlik-preview/npc-sanayi-v2.png',
  ...(await fs.readdir(path.join(root, sceneDir))).filter(f => f.endsWith('.png')).sort().map(f => `${sceneDir}/${f}`),
  ...(await fs.readdir(path.join(root, 'assets/images/brokerage/backgrounds'))).filter(f => f.endsWith('.png')).sort().map(f => `assets/images/brokerage/backgrounds/${f}`),
  ...['neutral-v1','pleased-v2','skeptical-v2','angry-v1','deal-ready-v1'].map(n => `assets/images/brokerage/characters/murat/${n}.png`),
  ...['emre','kemal','selim','hasan','orhan'].flatMap(id => ['neutral','pleased','skeptical','angry','deal-ready'].map(expression => `assets/images/brokerage/characters/${id}/${expression}-v1.png`)),
 ];
 const results = [];
 for (const source of files) {
  const target = source.replace(/\.png$/, '.webp');
  const input = path.join(root, source), output = path.join(root, target);
  const before = await sharp(input).metadata();
  const buffer = await sharp(input).webp({quality:84, alphaQuality:100, effort:6}).toBuffer();
  try { await fs.writeFile(output, buffer, {flag:'wx'}); }
  catch (error) { if(error.code !== 'EEXIST') throw error; }
  const after = await sharp(output).metadata();
  if(before.width !== after.width || before.height !== after.height || before.hasAlpha !== after.hasAlpha) throw Error(`Metadata mismatch: ${target}`);
  results.push({source,target,width:after.width,height:after.height,png:(await fs.stat(input)).size,webp:(await fs.stat(output)).size});
 }
 const totals = results.reduce((s,r) => ({png:s.png+r.png,webp:s.webp+r.webp}), {png:0,webp:0});
 console.log(JSON.stringify({results,totals,savingPercent:100*(1-totals.webp/totals.png)},null,2));
}
main().catch(error => {console.error(error);process.exitCode=1;});
