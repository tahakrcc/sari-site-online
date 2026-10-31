const SECRET_KEY = /(authorization|auth|token|secret|password|private.?key|cookie|session|email)/i;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/gi;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const JWT = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const EMAIL = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const PUSH_TOKEN = /(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]/g;
const URL_QUERY = /(https?:\/\/[^\s?#]+)(?:\?[^\s#]*)?(?:#[^\s]*)?/gi;

export function redactOperationalText(value: unknown, key = '', max = 500): string {
  if (SECRET_KEY.test(key)) return '[REDACTED]';
  const text = typeof value === 'string' ? value : value instanceof Error ? value.message : String(value ?? '');
  return text
    .replace(PRIVATE_KEY, '[REDACTED_PRIVATE_KEY]')
    .replace(BEARER, 'Bearer [REDACTED]')
    .replace(JWT, '[REDACTED_TOKEN]')
    .replace(PUSH_TOKEN, '[REDACTED_PUSH_TOKEN]')
    .replace(EMAIL, '[REDACTED_EMAIL]')
    .replace(URL_QUERY, '$1')
    .replace(/(["']?(?:password|token|secret|authorization|cookie|session|recoveryCode)["']?\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,;}]+)/gi, '$1[REDACTED]')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
    .slice(0, max);
}

export function operationalFingerprint(context: string, message: string, stack?: string): string {
  const input = `${context}|${message.split('\n')[0]}|${(stack ?? '').split('\n').slice(0, 3).join('\n')}`;
  let hash = 0x811c9dc5;
  for (let index = 0; index < input.length; index += 1) {
    hash ^= input.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `op-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

