import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const root = process.cwd();
const background = '/Users/tk/.codex/generated_images/01a08884-d79a-7460-9ad5-c09a846ecb7f/exec-c8aaaf95-da79-425f-8176-925d95ddfb82.png';
const logo = path.join(root, 'assets/images/brand-header.png');
const outputRoot = path.join(root, 'assets/app-store/final');

const slides = [
  {
    source: '/Users/tk/Downloads/IMG_8663.PNG',
    slug: '01-galerini-kur',
    title: ['Kendi Galerini', 'Kur'],
    subtitle: 'Piyasayı takip et, doğru araçlarla büyü.',
  },
  {
    source: '/Users/tk/Downloads/IMG_8662.PNG',
    slug: '02-canli-pazar',
    title: ['Canlı Pazarda', 'Al & Sat'],
    subtitle: 'Binlerce ilanı keşfet, fırsatı yakala.',
  },
  {
    source: '/Users/tk/Downloads/IMG_8665.PNG',
    slug: '03-ilanini-yayinla',
    title: ['İlanını Hazırla', 'Kazancını Belirle'],
    subtitle: 'Aracını değerinde satışa çıkar.',
  },
  {
    source: '/Users/tk/Downloads/IMG_8666.PNG',
    slug: '04-fotograf-studyosu',
    title: ['Her Açıdan', 'Kendini Göster'],
    subtitle: '3D stüdyoda kusursuz ilan fotoğrafları çek.',
  },
  {
    source: '/Users/tk/Downloads/IMG_8664.PNG',
    slug: '05-guvenli-ticaret',
    title: ['Güvenli Pazarlık', 'Akıllı Ticaret'],
    subtitle: 'Mesajlaş, teklifleri değerlendir, anlaşmayı kapat.',
  },
];

const layouts = {
  appstore: {
    width: 1290,
    height: 2796,
    logoWidth: 470,
    logoTop: 64,
    titleTop: 340,
    titleSize: 108,
    titleGap: 116,
    subtitleTop: 620,
    subtitleSize: 38,
    shotWidth: 820,
    shotTop: 900,
    radius: 58,
    frame: 18,
  },
  playstore: {
    width: 1080,
    height: 1920,
    logoWidth: 360,
    logoTop: 34,
    titleTop: 255,
    titleSize: 76,
    titleGap: 82,
    subtitleTop: 430,
    subtitleSize: 29,
    shotWidth: 590,
    shotTop: 600,
    radius: 44,
    frame: 14,
  },
};

function xml(value) {
  return value.replace(/[<>&'\"]/g, (char) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[char]);
}

function textOverlay(slide, layout) {
  const center = layout.width / 2;
  const titleLines = slide.title.map((line, index) =>
    `<text x="${center}" y="${layout.titleTop + index * layout.titleGap}" text-anchor="middle" font-family="Helvetica Neue,Arial,sans-serif" font-size="${layout.titleSize}" font-weight="900" letter-spacing="-2" fill="${index === 0 ? '#FFFFFF' : '#FFD21C'}">${xml(line)}</text>`
  ).join('');

  return Buffer.from(`
    <svg width="${layout.width}" height="${layout.height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stop-color="#020815" stop-opacity="0.26"/>
          <stop offset="0.42" stop-color="#020815" stop-opacity="0.12"/>
          <stop offset="1" stop-color="#020815" stop-opacity="0.52"/>
        </linearGradient>
      </defs>
      <rect width="100%" height="100%" fill="url(#shade)"/>
      ${titleLines}
      <text x="${center}" y="${layout.subtitleTop}" text-anchor="middle" font-family="Helvetica Neue,Arial,sans-serif" font-size="${layout.subtitleSize}" font-weight="500" fill="#EAF2FF">${xml(slide.subtitle)}</text>
    </svg>
  `);
}

async function roundedScreenshot(source, width, height, radius) {
  const resized = await sharp(source).resize(width, height, { fit: 'cover' }).png().toBuffer();
  const mask = Buffer.from(`<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg"><rect width="${width}" height="${height}" rx="${radius}" fill="white"/></svg>`);
  return sharp(resized).composite([{ input: mask, blend: 'dest-in' }]).png().toBuffer();
}

function phoneFrame(layout, x, y, width, height) {
  const outerX = x - layout.frame;
  const outerY = y - layout.frame;
  const outerW = width + layout.frame * 2;
  const outerH = height + layout.frame * 2;
  return Buffer.from(`
    <svg width="${layout.width}" height="${layout.height}" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <filter id="shadow" x="-30%" y="-20%" width="160%" height="160%">
          <feDropShadow dx="0" dy="24" stdDeviation="28" flood-color="#000000" flood-opacity="0.72"/>
        </filter>
        <linearGradient id="rim" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#FFD21C"/>
          <stop offset="0.38" stop-color="#FFFFFF"/>
          <stop offset="1" stop-color="#1478B8"/>
        </linearGradient>
      </defs>
      <rect x="${outerX}" y="${outerY}" width="${outerW}" height="${outerH}" rx="${layout.radius + layout.frame}" fill="#02050B" filter="url(#shadow)"/>
      <rect x="${outerX}" y="${outerY}" width="${outerW}" height="${outerH}" rx="${layout.radius + layout.frame}" fill="none" stroke="url(#rim)" stroke-width="${layout.frame}"/>
    </svg>
  `);
}

async function renderSlide(slide, target, layout) {
  const shotHeight = Math.round(layout.shotWidth * 1792 / 828);
  const shotX = Math.round((layout.width - layout.shotWidth) / 2);
  const logoImage = await sharp(logo).resize({ width: layout.logoWidth }).png().toBuffer();
  const logoMeta = await sharp(logoImage).metadata();
  const screenshot = await roundedScreenshot(slide.source, layout.shotWidth, shotHeight, layout.radius);

  const canvas = sharp(background)
    .resize(layout.width, layout.height, { fit: 'cover', position: 'centre' })
    .flatten({ background: '#06122B' });

  await canvas
    .composite([
      { input: textOverlay(slide, layout), left: 0, top: 0 },
      { input: logoImage, left: Math.round((layout.width - layout.logoWidth) / 2), top: layout.logoTop },
      { input: phoneFrame(layout, shotX, layout.shotTop, layout.shotWidth, shotHeight), left: 0, top: 0 },
      { input: screenshot, left: shotX, top: layout.shotTop },
    ])
    .removeAlpha()
    .png({ compressionLevel: 9, palette: false })
    .toFile(target);

  return { logoHeight: logoMeta.height, shotHeight };
}

await fs.mkdir(path.join(outputRoot, 'app-store-iphone-6.9'), { recursive: true });
await fs.mkdir(path.join(outputRoot, 'google-play-phone'), { recursive: true });
await fs.copyFile(background, path.join(outputRoot, 'ai-background-source.png'));

for (const [platform, layout] of Object.entries(layouts)) {
  const directory = platform === 'appstore' ? 'app-store-iphone-6.9' : 'google-play-phone';
  for (const slide of slides) {
    const target = path.join(outputRoot, directory, `${slide.slug}.png`);
    await renderSlide(slide, target, layout);
    console.log(target);
  }
}
