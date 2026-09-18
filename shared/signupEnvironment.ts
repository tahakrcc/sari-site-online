const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function isLocalConvexUrl(value: string | undefined): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const hostname = url.hostname.replace(/^\[|\]$/gu, '');
    return url.protocol === 'http:' && LOOPBACK_HOSTS.has(hostname);
  } catch {
    return false;
  }
}

// İstemcinin gönderdiği bir alana güvenilmez. Yerel kayıt kolaylığı ancak
// deployment'a özel bayrak açıkken VE Convex gerçekten loopback'te çalışırken
// etkinleşir. Böylece bayrağın canlı ortama yanlışlıkla eklenmesi tek başına
// doğrulamayı devre dışı bırakamaz.
export function canSkipSignupProof(flag: string | undefined, convexUrl: string | undefined): boolean {
  return flag === '1' && isLocalConvexUrl(convexUrl);
}
