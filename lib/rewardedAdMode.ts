/** Local backends cannot receive Google's public SSV callbacks. */
export function usesSampleRewardedAd(dev: boolean, ssvTest: string | undefined, backendUrl: string | undefined) {
  if (!dev) return false;
  if (ssvTest !== '1') return true;
  try {
    const host = new URL(backendUrl ?? '').hostname;
    return host === 'localhost' || host === '::1' || host === '[::1]' || host.startsWith('127.')
      || host.startsWith('192.168.') || host.startsWith('10.') || /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  } catch { return true; }
}

export function allowsLocalTestReward(dev: boolean, backendUrl: string | undefined) {
  if (!dev) return false;
  try { const url = new URL(backendUrl ?? ''); return url.protocol === 'http:' && ['127.0.0.1', 'localhost', '[::1]', '10.0.2.2'].includes(url.hostname); }
  catch { return false; }
}
