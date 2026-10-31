import { userFacingErrorMessage } from './errorPresentation';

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

export function serverErrorNotice(raw: string): ServerErrorNotice {
  if (raw.includes('[CONVEX FATAL ERROR]')) {
    return {
      title: 'Sunucu bağlantısı kurulamadı',
      message: 'Bağlantını kontrol edip birkaç saniye sonra tekrar dene.',
    };
  }

  return {
    title: raw.includes('[CONVEX Q(') ? 'Veriler yüklenemedi' : 'İşlem tamamlanamadı',
    message: userFacingErrorMessage(raw, 'Sunucu işlemi tamamlayamadı. Lütfen tekrar dene.'),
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
      // Telemetry delivery is best effort; its own failure must not alert users.
      if (/\[CONVEX M\(operationalEvents:report\)\]/.test(raw)) return;
      diagnosticLog('[convex-error]', raw);
      // Auth forms own their errors (including connection failures). Avoid a
      // second generic server popup over the actionable inline message.
      if (/\[CONVEX A\(auth:signIn\)\]/.test(raw)) return;
      // A completed brokerage sale briefly blocks a new search; the sale hub
      // displays the countdown and owns this expected response.
      if (/\[CONVEX M\(brokerageSales:start\)\]/.test(raw) && raw.includes('BROKERAGE_COOLDOWN')) return;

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
