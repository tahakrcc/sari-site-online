import { buildSync } from 'esbuild';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Tanıtım sitesindeki yasal sayfaları uygulamanın kendi metinlerinden üretir.
// Böylece uygulama içi metin ile web sayfası tek kaynaktan gelir ve zamanla
// birbirinden sapmaz. Kaynak: lib/legal.ts
//
// Çalıştırma: node scripts/build-site.mjs

const root = new URL('..', import.meta.url);
const outDir = new URL('site/', root);

// lib/legal.ts saf veridir; Node'un doğrudan çalıştıramadığı TypeScript olduğu
// için esbuild ile geçici bir JS modülüne derlenip içe aktarılır.
async function loadLegal() {
  const temp = mkdtempSync(join(tmpdir(), 'sari-araba-site-'));
  const outfile = join(temp, 'legal.mjs');
  try {
    buildSync({
      entryPoints: [new URL('lib/legal.ts', root).pathname],
      outfile,
      bundle: true,
      format: 'esm',
      platform: 'neutral',
      target: 'es2022',
    });
    return await import(pathToFileURL(outfile).href);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

const escapeHtml = (value) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// Metin gövdesi düz satırlardan oluşur. "1. Başlık" gibi numaralı satırlar
// başlık, kalanlar paragraftır. Boş satırlar yalnızca ayraçtır.
function bodyToHtml(body) {
  const lines = body.split('\n');
  const parts = [];
  let updated = null;
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) continue;
    if (updated === null && /^Son güncelleme:|^Last updated:/.test(line)) {
      updated = line;
      continue;
    }
    if (/^\d+\.\s+\S/.test(line) && line.length < 90 && !line.endsWith('.')) {
      parts.push(`<h2>${escapeHtml(line)}</h2>`);
    } else {
      parts.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  return { updated, html: parts.join('\n      ') };
}

function page({ title, description, updated, content, notice }) {
  return `<!doctype html>
<html lang="tr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Sarı Araba</title>
<meta name="description" content="${escapeHtml(description)}">
<meta name="theme-color" content="#FFD21C">
<link rel="icon" href="assets/favicon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wght@600;700;800&family=IBM+Plex+Mono:wght@500;600&family=IBM+Plex+Sans:wght@400;500;600&display=swap">
<link rel="stylesheet" href="assets/site.css">
</head>
<body>

<header class="topbar">
  <div class="shell topbar-inner">
    <a href="index.html" aria-label="Sarı Araba ana sayfa"><img src="assets/logo.png" alt="Sarı Araba"></a>
    <nav>
      <a href="gizlilik.html">Gizlilik</a>
      <a href="kullanim-kosullari.html">Koşullar</a>
      <a href="destek.html">Destek</a>
    </nav>
  </div>
</header>

<main>
  <section>
    <div class="shell">
      <a class="back" href="index.html">← Ana sayfa</a>
      <article class="doc">
        <h1>${escapeHtml(title)}</h1>
        ${updated ? `<p class="updated">${escapeHtml(updated)}</p>` : ''}
        ${notice ?? ''}
      ${content}
      </article>
    </div>
  </section>
</main>

<footer>
  <div class="shell">
    <div class="foot-grid">
      <div>
        <span class="foot-brand"><img src="assets/logo.png" alt="Sarı Araba"></span>
        <p style="color: var(--muted); font-size: 0.92rem; max-width: 34ch;">Gerçek zamanlı araç alım-satım, koleksiyon ve galeri yönetimi oyunu.</p>
      </div>
      <div>
        <h4>Oyun</h4>
        <ul>
          <li><a href="index.html#nasil">Nasıl oynanır</a></li>
          <li><a href="index.html#oyun">Oyunda neler var</a></li>
          <li><a href="index.html#sss">Sık sorulanlar</a></li>
        </ul>
      </div>
      <div>
        <h4>Yasal ve Destek</h4>
        <ul>
          <li><a href="gizlilik.html">Gizlilik ve KVKK</a></li>
          <li><a href="kullanim-kosullari.html">Kullanım Koşulları</a></li>
          <li><a href="destek.html">Destek</a></li>
          <li><a href="hesap-silme.html">Hesap Silme</a></li>
        </ul>
      </div>
    </div>
    <div class="foot-note">
      <span>&copy; 2026 Sarı Araba</span>
      <span>Apple, App Store, Google Play adları ilgili sahiplerinin tescilli markalarıdır.</span>
    </div>
  </div>
</footer>

</body>
</html>
`;
}

const { legalDocuments } = await loadLegal();

const targets = [
  { type: 'privacy_notice', file: 'gizlilik.html', description: 'Sarı Araba gizlilik ve KVKK aydınlatma metni.' },
  { type: 'terms', file: 'kullanim-kosullari.html', description: 'Sarı Araba kullanım koşulları.' },
  { type: 'support_policy', file: 'destek.html', description: 'Sarı Araba destek ve şikâyet politikası.' },
];

const placeholders = [];

for (const target of targets) {
  const document = legalDocuments[target.type].tr;
  const { updated, html } = bodyToHtml(document.body);
  if (document.body.includes('[YAYIN ÖNCESİ:')) placeholders.push(target.file);
  const output = page({
    title: document.title,
    description: target.description,
    updated,
    content: html,
  });
  writeFileSync(new URL(target.file, outDir), output, 'utf8');
  console.log(`yazıldı: site/${target.file}`);
}

if (placeholders.length) {
  console.warn(`\nUYARI: bu sayfalarda "[YAYIN ÖNCESİ: ...]" alanları var — yayına almadan önce lib/legal.ts içinde doldurun:`);
  for (const file of placeholders) console.warn(`  - site/${file}`);
}
