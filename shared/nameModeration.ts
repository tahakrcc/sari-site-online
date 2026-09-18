// Kullanıcı adı ve görünen ad için moderasyon: rezerve (admin/sistem taklidi) +
// küfür/uygunsuz kelime tespiti. Hem istemci (anlık uyarı) hem sunucu (otorite)
// aynı modülü kullanır.

// Türkçe karakter + leetspeak katlaması: taklitleri (adm1n, @dmin, admın) yakalar.
export function foldName(value: string): string {
  return value
    .toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/İ/g, 'i')
    .replace(/ş/g, 's').replace(/ç/g, 'c').replace(/ğ/g, 'g')
    .replace(/ü/g, 'u').replace(/ö/g, 'o')
    .replace(/[0@]/g, 'o').replace(/1|!|\|/g, 'i').replace(/3/g, 'e')
    .replace(/4/g, 'a').replace(/5|\$/g, 's').replace(/7/g, 't')
    .replace(/[^a-z]/g, '');
}

// Yalnızca yetkililere ait olması gereken / marka taklidi terimler. (Yaygın
// kelimeleri —owner/staff/root gibi— içermez; normal adlarda yanlış pozitif olmasın.)
const RESERVED = [
  'admin', 'administrator', 'administrador', 'yonetici', 'moderator',
  'sistem', 'system', 'helpdesk', 'superadmin', 'sariaraba', 'sahibinden',
];

// Uygunsuz kelimeler. Sadece kısa/yaygın adlarda yanlış pozitif üretmeyen,
// yeterince belirgin (≥5 harf) köklere yer verilir. ('oc', 'sik', 'oglu',
// 'nazi', 'amina' gibi normal Türkçe adlara takılanlar kasıtla dışarıda.)
const PROFANITY = [
  'orospu', 'sikeyim', 'sikerim', 'yarrak', 'gavat', 'kahpe', 'amcik',
  'aminakoy', 'gotveren', 'pezevenk', 'yavsak', 'ipne', 'fuck', 'shit', 'bitch', 'nigger', 'faggot',
];

export function reservedNameError(value: string): string | null {
  const folded = foldName(value);
  if (!folded) return null;
  if (RESERVED.some((word) => folded.includes(word))) {
    return 'Bu ad kullanılamaz (yetkili/sistem taklidi içeriyor).';
  }
  return null;
}

export function profanityNameError(value: string): string | null {
  const folded = foldName(value);
  if (!folded) return null;
  if (PROFANITY.some((word) => folded.includes(word))) {
    return 'Bu ad uygunsuz içerik barındırıyor.';
  }
  return null;
}

// Kullanıcı adı + görünen ad için birleşik moderasyon kontrolü.
export function nameModerationError(value: string): string | null {
  return reservedNameError(value) ?? profanityNameError(value);
}
