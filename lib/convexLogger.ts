type ConvexLogger = {
  logVerbose: (...args: unknown[]) => void;
  log: (...args: unknown[]) => void;
  warn: (...args: unknown[]) => void;
  error: (...args: unknown[]) => void;
};

type ServerErrorNotice = {
  title: string;
  message: string;
};

const NOTICE_COOLDOWN_MS = 4_000;

function stringifyLogArgs(args: unknown[]): string {
  return args
    .map((value) => {
      if (typeof value === 'string') return value;
      try {
        return JSON.stringify(value);
      } catch {
        return String(value);
      }
    })
    .join(' ');
}

function cleanServerMessage(raw: string): string | null {
  if (/Account\s+.+\s+already exists/i.test(raw)) {
    return 'Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seç.';
  }
  if (/Invalid credentials/i.test(raw)) {
    return 'Kullanıcı adı veya şifre hatalı.';
  }
  if (/not authenticated|unauthenticated|oturum bulunamadı/i.test(raw)) {
    return 'Oturumun sona ermiş olabilir. Tekrar giriş yapıp işlemi yeniden dene.';
  }

  const matches = [...raw.matchAll(/Uncaught (?:Convex)?Error:\s*([^\n]+)/gi)];
  const extracted = matches[matches.length - 1]?.[1]
    ?.replace(/^(?:Uncaught (?:Convex)?Error:\s*)+/gi, '')
    .trim();

  if (!extracted) return null;
  if (
    extracted.length > 220
    || /(?:TypeError|ReferenceError|Cannot read|node_modules|\.tsx?:\d+| at handler)/i.test(extracted)
  ) {
    return null;
  }
  return extracted;
}

export function serverErrorNotice(raw: string): ServerErrorNotice {
  if (raw.includes('[CONVEX FATAL ERROR]')) {
    return {
      title: 'Sunucu bağlantısı kurulamadı',
      message: 'Bağlantını kontrol edip birkaç saniye sonra tekrar dene.',
    };
  }

  return {
    title: raw.includes('[CONVEX Q(') ? 'Veriler yüklenemedi' : 'İşlem tamamlanamadı',
    message: cleanServerMessage(raw) ?? 'Sunucu işlemi tamamlayamadı. Lütfen tekrar dene.',
  };
}

// Convex'in varsayılan logger'ı başarısız ama istemci tarafından yakalanmış
// mutation/action sonuçlarını console.error'a yazar ve geliştirme LogBox'ını
// açar. Bu logger aynı hatayı normal uygulama uyarısına dönüştürür; teknik
// ayrıntıları ise LogBox üretmeyen console.log üzerinden erişilebilir tutar.
export function createAppConvexLogger(
  onServerError: (notice: ServerErrorNotice) => void,
  now: () => number = Date.now,
): ConvexLogger {
  let lastFingerprint = '';
  let lastNoticeAt = 0;

  const diagnosticLog = (...args: unknown[]) => {
    console.log(...args);
  };

  return {
    logVerbose: diagnosticLog,
    log: diagnosticLog,
    warn: (...args) => diagnosticLog('[convex-warning]', ...args),
    error: (...args) => {
      const raw = stringifyLogArgs(args);
      diagnosticLog('[convex-error]', raw);

      const fingerprint = raw
        .replace(/\[Request ID:\s*[^\]]+\]/gi, '')
        .replace(/\s+/g, ' ')
        .slice(0, 500);
      const currentTime = now();
      if (fingerprint === lastFingerprint && currentTime - lastNoticeAt < NOTICE_COOLDOWN_MS) return;

      lastFingerprint = fingerprint;
      lastNoticeAt = currentTime;
      onServerError(serverErrorNotice(raw));
    },
  };
}
