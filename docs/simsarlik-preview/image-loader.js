// Prefer lightweight delivery copies, then retain the original as a fallback.
export function loadSceneImage(pngPath) {
 return new Promise((resolve, reject) => {
  const image = new Image();
  image.decoding = 'async';
  let original = false;
  image.onload = () => resolve(image);
  image.onerror = () => {
   if (original) { reject(new Error('Görsel yüklenemedi')); return; }
   original = true;
   image.src = pngPath;
  };
  image.src = pngPath.replace(/\.png$/, '.webp');
 });
}
