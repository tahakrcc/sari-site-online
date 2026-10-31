const DEFAULT_ERROR_MESSAGE = 'İşlem şu anda tamamlanamadı. Lütfen tekrar dene.';

const TECHNICAL_ERROR_PATTERN = /(?:\[CONVEX|request\s*id|server\s+error|called by client|uncaught|typeerror|referenceerror|syntaxerror|nativemodule|storekit|billing(?:client| service)?|something went wrong|\b(?:failed|failure|invalid|unexpected|unavailable|unknown|exception|disconnected|denied)\b|node_modules|\bat\s+(?:handler|async|[\w$.<>]+\s*\()|\.tsx?:\d+|https?:\/\/[^\s]+\/(?:api|_next|functions?)|error:\s*\{|\bECONN|\bENOTFOUND|\bETIMEDOUT)/iu;

function rawErrorText(error: unknown): string {
  if (error instanceof Error) return error.message.trim();
  if (typeof error === 'string') return error.trim();
  if (error && typeof error === 'object') {
    const candidate = error as { data?: unknown; message?: unknown };
    if (typeof candidate.data === 'string') return candidate.data.trim();
    if (typeof candidate.message === 'string') return candidate.message.trim();
  }
  return '';
}

function extractBusinessMessage(raw: string): string {
  const matches = [...raw.matchAll(/Uncaught (?:Convex)?Error:\s*([^\n]+)/giu)];
  return (matches[matches.length - 1]?.[1] ?? '')
    .replace(/^(?:Uncaught (?:Convex)?Error:\s*)+/giu, '')
    .trim();
}

function isSafeBusinessMessage(message: string): boolean {
  return Boolean(message)
    && message.length <= 260
    && !TECHNICAL_ERROR_PATTERN.test(message)
    && !/[{}]|(?:^|\s)at\s+\S+\s*\(/u.test(message);
}

function knownErrorMessage(raw: string): string | null {
  if (raw.includes('BROKERAGE_COOLDOWN')) {
    return 'Yeni alıcı aramadan önce kısa bir süre bekle.';
  }
  if (raw.includes('BROKERAGE_INSUFFICIENT_BALANCE')) {
    return 'Bakiyen bu işlem için yeterli değil. Daha düşük bir teklif verebilir veya aracı geçebilirsin.';
  }
  if (/galeri envanter(?:in|iniz).*dolu|envanter kapasite(?:si|n).*dolu/iu.test(raw)) {
    const capacity = raw.match(/\((\d+)\s*\/\s*(\d+)\)/u);
    const label = capacity ? ` (${capacity[1]}/${capacity[2]})` : '';
    return `Galeri envanterin dolu${label}. Yeni araç almak için garajında yer aç.`;
  }
  if (/günlük fotoğraf yükleme sınır/iu.test(raw)) {
    return 'Son 24 saatteki fotoğraf yükleme sınırına ulaştın. Bir süre bekleyip ilanını yeniden yayınlamayı dene.';
  }
  if (/tamamlanmamış fotoğraf yükleme|eşzamanlı fotoğraf|concurrent.*upload/iu.test(raw)) {
    return 'Devam eden fotoğraf yüklemeleri henüz tamamlanmadı. Birkaç saniye bekleyip yeniden dene.';
  }
  if (/Account\s+.+\s+already exists|kullanıcı adı.*(?:alınmış|kullanılıyor)/iu.test(raw)) {
    return 'Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seç.';
  }
  if (/Invalid credentials|kullanıcı adı veya şifre hatalı/iu.test(raw)) {
    return 'Kullanıcı adı veya şifre hatalı.';
  }
  if (/not authenticated|unauthenticated|oturum (?:bulunamadı|sona erdi)|authentication required/iu.test(raw)) {
    return 'Oturumun sona ermiş olabilir. Tekrar giriş yapıp işlemi yeniden dene.';
  }
  if (/network|failed to fetch|connection|socket|internet|bağlantı|ulaşılam/iu.test(raw)) {
    return 'Bağlantı kurulamadı. İnternet bağlantını kontrol edip yeniden dene.';
  }
  if (/timeout|timed out|zaman aşım/iu.test(raw)) {
    return 'İşlem beklenenden uzun sürdü. Lütfen yeniden dene.';
  }
  if (/permission|not allowed|izin verilmedi|yetkin yok|forbidden/iu.test(raw)) {
    return 'Bu işlemi yapma yetkin bulunmuyor.';
  }
  if (/insufficient (?:funds|balance)|yetersiz bakiye|bakiye(?:niz|n)? yetersiz/iu.test(raw)) {
    return 'Bakiyen bu işlem için yeterli değil.';
  }
  if (/listing.*(?:closed|expired)|ilan.*(?:kapandı|süresi doldu|aktif değil)/iu.test(raw)) {
    return 'Bu ilan artık aktif değil. İlanlar sayfasından güncel araçları inceleyebilirsin.';
  }
  if (/upload|yükle(?:me|nemedi)|storage/iu.test(raw)) {
    return 'Fotoğraf yüklenemedi. Bağlantını kontrol edip yeniden dene.';
  }
  if (/purchase|payment|storekit|billing|satın alma|ödeme/iu.test(raw)) {
    return 'Satın alma tamamlanamadı. Lütfen biraz sonra yeniden dene.';
  }
  return null;
}

/** Kullanıcıya gösterilecek metinden sunucu, istek ve yığın ayrıntılarını ayıklar. */
export function userFacingErrorMessage(
  error: unknown,
  fallback = DEFAULT_ERROR_MESSAGE,
): string {
  const raw = rawErrorText(error);
  if (!raw) return fallback;

  const known = knownErrorMessage(raw);
  if (known) return known;

  const extracted = extractBusinessMessage(raw);
  const extractedKnown = knownErrorMessage(extracted);
  if (extractedKnown) return extractedKnown;
  if (isSafeBusinessMessage(extracted)) return extracted;

  if (TECHNICAL_ERROR_PATTERN.test(raw)) return fallback;
  if (/\b(?:failed|failure|invalid|unexpected|unavailable|unknown|exception|disconnected|denied|cancelled|canceled|not found|already|missing|required)\b/iu.test(raw)) {
    return fallback;
  }
  return isSafeBusinessMessage(raw) ? raw : fallback;
}

/** Normal uyarı metinlerini korur; teknik bir hata yapıştırılmışsa güvenli metne çevirir. */
export function sanitizeAlertMessage(message?: string): string | undefined {
  if (!message?.trim()) return message;
  if (message.includes('BROKERAGE_INSUFFICIENT_BALANCE') || message.includes('BROKERAGE_COOLDOWN')) {
    return userFacingErrorMessage(message);
  }
  return TECHNICAL_ERROR_PATTERN.test(message)
    ? userFacingErrorMessage(message)
    : message.trim();
}

export function sanitizeAlertTitle(title: string): string {
  if (!title.trim() || TECHNICAL_ERROR_PATTERN.test(title)) return 'İşlem tamamlanamadı';
  return title.trim();
}
