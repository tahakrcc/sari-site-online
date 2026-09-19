import { createHmac, randomUUID } from 'node:crypto';

const PROOF_TTL_MS = 5 * 60 * 1000;

function firstHeader(request, name) {
  const value = request.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function remoteIp(request) {
  const forwarded = firstHeader(request, 'x-vercel-forwarded-for') || firstHeader(request, 'x-forwarded-for');
  return (forwarded?.split(',')[0] || firstHeader(request, 'x-real-ip') || '').trim().slice(0, 80);
}

const ALLOWED_SCOPES = new Set(['signup', 'signin', 'admin-signin', 'recovery', 'recovery-regenerate']);

function turnstileAction(scope) {
  return scope.replaceAll('-', '_');
}

function proofFor(nonce, scope, secret) {
  const payload = Buffer.from(JSON.stringify({ v: 2, jti: randomUUID(), nonce, scope, exp: Date.now() + PROOF_TTL_MS }))
    .toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
}

export default async function handler(request, response) {
  response.setHeader('Cache-Control', 'private, no-store, max-age=0');
  response.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (request.method === 'GET') {
    const siteKey = process.env.TURNSTILE_SITE_KEY;
    if (!siteKey) return response.status(503).json({ error: 'Kayıt doğrulaması yapılandırılmadı.' });
    return response.status(200).json({ siteKey });
  }
  if (request.method !== 'POST') {
    response.setHeader('Allow', 'GET, POST');
    return response.status(405).json({ error: 'Desteklenmeyen istek.' });
  }

  const turnstileSecret = process.env.TURNSTILE_SECRET_KEY;
  const proofSecret = process.env.SIGNUP_PROOF_SECRET;
  const token = typeof request.body?.token === 'string' ? request.body.token : '';
  const nonce = typeof request.body?.nonce === 'string' ? request.body.nonce : '';
  const scope = typeof request.body?.scope === 'string' ? request.body.scope : '';
  if (!turnstileSecret || !proofSecret || proofSecret.length < 32) {
    return response.status(503).json({ error: 'Kayıt doğrulaması yapılandırılmadı.' });
  }
  if (!ALLOWED_SCOPES.has(scope) || !/^[a-f0-9-]{36}$/iu.test(nonce) || token.length < 20 || token.length > 4096) {
    return response.status(400).json({ error: 'Geçersiz doğrulama isteği.' });
  }

  const form = new URLSearchParams({ secret: turnstileSecret, response: token, idempotency_key: randomUUID() });
  const ip = remoteIp(request);
  if (ip) form.set('remoteip', ip);
  const verification = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: form,
  });
  const verdict = await verification.json();
  if (!verification.ok || verdict?.success !== true || verdict?.action !== turnstileAction(scope) || verdict?.cdata !== nonce) {
    return response.status(403).json({ error: 'İnsan doğrulaması başarısız oldu.' });
  }
  return response.status(200).json({ proof: proofFor(nonce, scope, proofSecret) });
}
