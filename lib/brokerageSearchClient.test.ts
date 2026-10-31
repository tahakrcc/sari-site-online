import { describe, expect, it, vi } from 'vitest';
import { createBrokerageSearchQueue, estimatedServerNow, remainingServerSeconds, type SearchPreferences } from './brokerageSearchClient';

const preferences: SearchPreferences = { budgetMin: 250000, budgetMax: 1500000, vehicleType: 'any', condition: 'mixed' };
function setup() {
  const disk = new Map<string, string>();
  const storage = { getItem: vi.fn(async (key: string) => disk.get(key) ?? null), setItem: vi.fn(async (key: string, value: string) => { disk.set(key, value); }), removeItem: vi.fn(async (key: string) => { disk.delete(key); }) };
  const send = vi.fn(async (_request: unknown) => ({ ok: true }));
  const makeRequestId = vi.fn(() => 'request_1234');
  const online = vi.fn(() => true);
  const options = { accountKey: 'playerA', storage, send, makeRequestId, online };
  return { disk, storage, send, makeRequestId, online, options, queue: createBrokerageSearchQueue(options) };
}
describe('Simsarlık cihaz istek güvenliği', () => {
  it('göndermeden önce kimliği saklar; başarıda temizler', async () => {
    const f = setup();
    f.send.mockImplementation(async () => { expect(f.disk.size).toBe(1); return { ok: true }; });
    await f.queue.start(preferences);
    expect(f.send).toHaveBeenCalledWith({ requestId: 'request_1234', preferences });
    expect(f.disk.size).toBe(0);
  });
  it('tekrar dokunma aynı promise ve tek istektir', async () => {
    const f = setup();
    const first = f.queue.start(preferences), second = f.queue.start(preferences);
    expect(first).toBe(second); await first; expect(f.send).toHaveBeenCalledTimes(1);
  });
  it('bekleme sırasında değiştirilen form ilk isteğin tercihlerini değiştirmez', async () => {
    const f = setup();
    const form = { ...preferences };
    const request = f.queue.start(form);
    form.budgetMax = 500000;
    await request;
    expect(f.send).toHaveBeenCalledWith({ requestId: 'request_1234', preferences });
  });
  it('ağ hatası ve uygulama yeniden açılışı aynı kimlikle devam eder', async () => {
    const f = setup(); f.send.mockRejectedValueOnce(new Error('connection lost'));
    await expect(f.queue.start(preferences)).rejects.toThrow('connection lost');
    f.queue.dispose(); const reopened = createBrokerageSearchQueue(f.options);
    await reopened.start(preferences);
    expect(f.makeRequestId).toHaveBeenCalledTimes(1);
    expect(f.send.mock.calls[0][0]).toEqual(f.send.mock.calls[1][0]);
  });
  it('belirsiz istekte farklı tercih sessizce yeni arama yaratmaz', async () => {
    const f = setup(); f.send.mockRejectedValueOnce(new Error('timeout'));
    await expect(f.queue.start(preferences)).rejects.toThrow();
    await expect(f.queue.start({ ...preferences, budgetMax: 500000 })).rejects.toThrow('BROKERAGE_PENDING_REQUEST');
    expect((await f.queue.pending())?.preferences).toEqual(preferences);
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it('kesin iş kuralı reddi kimliği temizler, yeni tercih denenebilir', async () => {
    const f = setup(); f.send.mockResolvedValue({ ok: false });
    expect(await f.queue.start(preferences)).toEqual({ ok: false });
    expect(await f.queue.pending()).toBeNull();
  });
  it('çevrimdışı istek göndermez veya kayıt oluşturmaz', async () => {
    const f = setup(); f.online.mockReturnValue(false);
    await expect(f.queue.start(preferences)).rejects.toThrow('BROKERAGE_OFFLINE');
    expect(f.send).not.toHaveBeenCalled(); expect(f.disk.size).toBe(0);
  });
  it('disk yazma hatasında sunucuya göndermez', async () => {
    const f = setup(); f.storage.setItem.mockRejectedValueOnce(new Error('disk full'));
    await expect(f.queue.start(preferences)).rejects.toThrow('disk full'); expect(f.send).not.toHaveBeenCalled();
  });
  it('hesaplar arasında bekleyen kimlik karışmaz', async () => {
    const f = setup(); f.send.mockRejectedValueOnce(new Error('timeout'));
    await expect(f.queue.start(preferences)).rejects.toThrow();
    const other = createBrokerageSearchQueue({ ...f.options, accountKey: 'playerB', makeRequestId: () => 'request_other' });
    await other.start(preferences);
    expect((await f.queue.pending())?.requestId).toBe('request_1234');
  });
  it('bozuk yerel kayıt yeni arama başlatmaz', async () => {
    const f = setup(); f.disk.set('brokerage-search-request:v1:playerA', '{broken');
    await expect(f.queue.start(preferences)).rejects.toThrow('BROKERAGE_LOCAL_REQUEST_INVALID'); expect(f.send).not.toHaveBeenCalled();
  });
  it('kapanan istemci gecikmiş disk okumasından sonra göndermez', async () => {
    const f = setup(); const pending = f.queue.start(preferences); f.queue.dispose();
    await expect(pending).rejects.toThrow('BROKERAGE_CLIENT_CLOSED'); expect(f.send).not.toHaveBeenCalled();
  });
  it('geçersiz bütçe göndermeden reddedilir', async () => {
    const f = setup();
    for (const budgetMax of [-1, 0, Infinity, NaN, 1.5]) await expect(f.queue.start({ ...preferences, budgetMax })).rejects.toThrow('BROKERAGE_INVALID_PREFERENCES');
    expect(f.send).not.toHaveBeenCalled();
  });
});
describe('Sunucuya bağlı gösterim saati', () => {
  it('cihaz duvar saati yerine monoton geçen süreyi kullanır', () => {
    const anchor = { serverNow: 100000, monotonicAt: 500 };
    expect(estimatedServerNow(anchor, 2500)).toBe(102000);
    expect(remainingServerSeconds(130000, anchor, 2500)).toBe(28);
    expect(remainingServerSeconds(130000, anchor, 50000)).toBe(0);
  });
  it('eşitleme yokken veya monoton saat geri giderse süre uydurmaz', () => {
    expect(estimatedServerNow(null, 1000)).toBeNull();
    expect(remainingServerSeconds(3000, { serverNow: 1000, monotonicAt: 2000 }, 100)).toBeNull();
  });
});
