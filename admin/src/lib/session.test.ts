import { afterEach, expect, it, vi } from 'vitest';
import { apiRequest } from '../demoSession';

afterEach(() => { vi.unstubAllGlobals(); });

it('JSON kaydı POST ile panel servisine yollar', async () => {
  const fetch = vi.fn().mockResolvedValue(Response.json({ ok: true }));
  vi.stubGlobal('fetch', fetch);
  await expect(apiRequest('players', { level: 1 })).resolves.toEqual({ ok: true });
  expect(fetch).toHaveBeenCalledWith('/api/players', expect.objectContaining({ method: 'POST', body: '{"level":1}' }));
});

it('oturum kaybını bildirir ve HTML yanıtını reddeder', async () => {
  vi.stubGlobal('fetch', vi.fn()
    .mockResolvedValueOnce(Response.json({ error: 'Oturum gerekli.' }, { status: 401 }))
    .mockResolvedValueOnce(new Response('<html>')));
  await expect(apiRequest('players')).rejects.toThrow('Oturum gerekli.');
  await expect(apiRequest('support')).rejects.toThrow('Java servisi çalışmıyor.');
});
