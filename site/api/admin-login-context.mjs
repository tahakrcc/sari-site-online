import { createHmac } from 'node:crypto';

function header(request, name) {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function decoded(value) {
  if (!value) return undefined;
  try { return decodeURIComponent(value); } catch { return value; }
}

export default function handler(request, response) {
  response.setHeader('Cache-Control', 'private, no-store, max-age=0');
  if (request.method !== 'GET') {
    response.setHeader('Allow', 'GET');
    response.status(405).json({ error: 'Yalnızca GET desteklenir.' });
    return;
  }
  const secret = process.env.ADMIN_LOGIN_CONTEXT_SECRET;
  const challenge = typeof request.query?.challenge === 'string' ? request.query.challenge : '';
  if (!secret || secret.length < 32) {
    response.status(503).json({ error: 'Giriş kaydı yapılandırılmadı.' });
    return;
  }
  if (!/^[a-f0-9-]{36}$/iu.test(challenge)) {
    response.status(400).json({ error: 'Geçersiz giriş kaydı isteği.' });
    return;
  }
  const forwarded = header(request, 'x-vercel-forwarded-for') || header(request, 'x-forwarded-for');
  const ip = (forwarded?.split(',')[0] || header(request, 'x-real-ip') || 'Bilinmiyor').trim().slice(0, 80);
  const issuedAt = Date.now();
  const city = decoded(header(request, 'x-vercel-ip-city'))?.slice(0, 80);
  const region = decoded(header(request, 'x-vercel-ip-country-region'))?.slice(0, 80);
  const country = decoded(header(request, 'x-vercel-ip-country'))?.slice(0, 80);
  const userAgent = header(request, 'user-agent')?.slice(0, 300);
  const payload = JSON.stringify([challenge, issuedAt, ip, city ?? '', region ?? '', country ?? '', userAgent ?? '']);
  const signature = createHmac('sha256', secret).update(payload).digest('hex');
  response.status(200).json({
    challenge,
    issuedAt,
    signature,
    ip,
    city,
    region,
    country,
    userAgent,
  });
}
