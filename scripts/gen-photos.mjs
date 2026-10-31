// Araç stüdyo fotoğrafı üretici — tanıtım sitesi için.
// Oyunun kendi stüdyosuyla (WebViewVehicleStudio) AYNI ayarlar kullanılır:
// beyaz zemin, camera-orbit "-35deg 78deg auto", environment neutral, exposure 1.
// Node bir HTTP sunucusu açar; tarayıcı model-viewer ile her GLB'yi render edip
// toDataURL ile yakalar ve POST /save ile diske yazar. Token israfı yok.
import http from "node:http";
import { readFile, writeFile } from "node:fs/promises";
import { extname, join } from "node:path";

const ROOT = process.cwd();
const OUT = join(ROOT, "site/assets/models/photos");
const PORT = 4611;

// model3d slug -> GLB yolu. Corvette için sitedeki optimize edilmiş dosya.
const GLB = (slug) =>
  slug === "chevrol-corvet-c7"
    ? "site/assets/models/showcase-corvette.glb"
    : `models-dist/${slug}.glb`;

// Tanıtım feed'inde gösterilecek araçlar (gerçek katalog isim/fiyatları).
const VEHICLES = [
  { slug: "chevrol-corvet-c7", file: "corvette-c7" },
  { slug: "bmv-320i",          file: "bmw-320i" },
  { slug: "bmv-m4",            file: "bmv-m4" },
  { slug: "tesva-modul-y",     file: "tesla-model-y" },
  { slug: "aurin-q5",          file: "audi-q5" },
  { slug: "yamaho-r25",        file: "yamaha-r25" },
];

const MIME = { ".glb": "model/gltf-binary", ".js": "text/javascript", ".html": "text/html" };

const page = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;height:100%;background:#fff}#mv{width:1000px;height:562px;--poster-color:transparent}#log{font:13px monospace;padding:8px}</style>
<script type="module" src="/site/assets/model-viewer.min.js"></script>
</head><body>
<model-viewer id="mv" camera-controls interaction-prompt="none" shadow-intensity="1" exposure="1"
  environment-image="neutral" camera-orbit="-35deg 78deg auto" disable-zoom></model-viewer>
<pre id="log">başlıyor…</pre>
<script>
const V = ${JSON.stringify(VEHICLES)};
const mv = document.getElementById('mv');
const log = document.getElementById('log');
const say = (t) => { log.textContent += "\\n" + t; };
const load = (src) => new Promise((res, rej) => {
  const ok = () => { mv.removeEventListener('load', ok); res(); };
  mv.addEventListener('load', ok, { once: true });
  mv.src = src;
  setTimeout(() => res(), 15000); // güvenlik
});
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function composite(dataUrl) {
  const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = dataUrl; });
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0);
  return c.toDataURL('image/jpeg', 0.9);
}
(async () => {
  for (const v of V) {
    say('yükleniyor: ' + v.slug);
    await load('/glb/' + v.slug + '.glb');
    await wait(1400); // ışık/gölge otursun
    let png; try { png = mv.toDataURL('image/png'); } catch (e) { say('HATA toDataURL ' + e); continue; }
    const jpg = await composite(png);
    const r = await fetch('/save/' + v.file + '.jpg', { method: 'POST', body: jpg });
    say('kaydedildi: ' + v.file + ' -> ' + (await r.text()));
  }
  say('BİTTİ');
  document.title = 'DONE';
})();
</script>
</body></html>`;

const server = http.createServer(async (req, res) => {
  try {
    const url = decodeURIComponent(req.url.split("?")[0]);
    if (url === "/" ) { res.writeHead(200, { "content-type": "text/html" }); return res.end(page); }
    if (url.startsWith("/glb/")) {
      const slug = url.slice(5).replace(/\.glb$/, "");
      const buf = await readFile(join(ROOT, GLB(slug)));
      res.writeHead(200, { "content-type": "model/gltf-binary" }); return res.end(buf);
    }
    if (url.startsWith("/save/") && req.method === "POST") {
      const name = url.slice(6);
      let body = "";
      req.on("data", (d) => (body += d));
      req.on("end", async () => {
        const b64 = body.replace(/^data:image\/\w+;base64,/, "");
        await writeFile(join(OUT, name), Buffer.from(b64, "base64"));
        res.writeHead(200); res.end("ok " + name);
        console.log("saved", name, Math.round(b64.length / 1024) + "KB");
      });
      return;
    }
    if (url.startsWith("/site/")) {
      const buf = await readFile(join(ROOT, url.slice(1)));
      res.writeHead(200, { "content-type": MIME[extname(url)] || "application/octet-stream" }); return res.end(buf);
    }
    res.writeHead(404); res.end("nope");
  } catch (e) { res.writeHead(500); res.end(String(e)); }
});
server.listen(PORT, () => console.log("render server on http://localhost:" + PORT));
