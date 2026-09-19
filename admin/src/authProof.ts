const VERIFICATION_URL = (import.meta.env.VITE_AUTH_VERIFICATION_URL as string | undefined)
  ?? 'https://sariaraba.com.tr/kayit-dogrula.html';

type ProofMessage = {
  type: 'sariaraba-auth-proof';
  nonce: string;
  scope: 'admin-signin';
  proof: string;
};

export async function obtainAdminAuthVerification(): Promise<{ authNonce: string; authProof: string }> {
  const authNonce = crypto.randomUUID();
  const verification = new URL(VERIFICATION_URL, window.location.href);
  verification.searchParams.set('nonce', authNonce);
  verification.searchParams.set('scope', 'admin-signin');
  verification.searchParams.set('mode', 'popup');
  verification.searchParams.set('returnOrigin', window.location.origin);
  const expectedOrigin = verification.origin;
  const popup = window.open(verification, 'sariaraba-auth-proof', 'popup,width=520,height=720');
  if (!popup) throw new Error('Güvenlik doğrulama penceresi açılamadı. Açılır pencerelere izin verin.');

  return await new Promise((resolve, reject) => {
    const timeout = window.setTimeout(() => finish(new Error('Güvenlik doğrulamasının süresi doldu.')), 6 * 60 * 1000);
    const poll = window.setInterval(() => {
      if (popup.closed) finish(new Error('Güvenlik doğrulaması tamamlanmadı.'));
    }, 500);
    const onMessage = (event: MessageEvent<unknown>) => {
      if (event.origin !== expectedOrigin || event.source !== popup) return;
      const data = event.data as Partial<ProofMessage> | null;
      if (data?.type !== 'sariaraba-auth-proof' || data.nonce !== authNonce
        || data.scope !== 'admin-signin' || typeof data.proof !== 'string') return;
      finish(null, { authNonce, authProof: data.proof });
    };
    const finish = (error: Error | null, result?: { authNonce: string; authProof: string }) => {
      window.clearTimeout(timeout);
      window.clearInterval(poll);
      window.removeEventListener('message', onMessage);
      if (!popup.closed) popup.close();
      if (error) reject(error);
      else if (result) resolve(result);
    };
    window.addEventListener('message', onMessage);
  });
}
