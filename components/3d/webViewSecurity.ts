const HEX_COLOR = /^#[0-9a-f]{6}$/iu;
const CAMERA_ORBIT = /^-?\d{1,3}(?:\.\d+)?deg\s+\d{1,3}(?:\.\d+)?deg\s+(?:auto|\d+(?:\.\d+)?m)$/u;

export function safeCssColor(value: string, fallback: string) {
  return HEX_COLOR.test(value) ? value : fallback;
}

export function safeCameraOrbit(value: string) {
  return CAMERA_ORBIT.test(value) ? value : '-35deg 78deg auto';
}

export function escapeHtmlAttribute(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

// JSON.stringify tek başına </script> dizisini etkisizleştirmez. HTML açısından
// anlamlı karakterleri unicode kaçışına çevirerek veriyi script bloğunda tutar.
export function safeInlineJson(value: unknown) {
  return JSON.stringify(value)
    .replaceAll('<', '\\u003c')
    .replaceAll('>', '\\u003e')
    .replaceAll('&', '\\u0026')
    .replaceAll('\u2028', '\\u2028')
    .replaceAll('\u2029', '\\u2029');
}

export function isAllowedInlineNavigation(url: string) {
  return url === 'about:blank' || url === 'about:srcdoc';
}
