import { afterEach, expect, it, vi } from 'vitest';
import { loadAllPhotoModels, capturePhotoSet } from './catalogPhotoBatch';
import { uploadBlobWithTimeout } from './upload';

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

it('katalog sayfalarında yinelenen modelin güncel kaydını bir kez döndürür', async () => {
  const progress = vi.fn();
  const load = vi.fn()
    .mockResolvedValueOnce({ page: [{ id: 'a', year: 2021 }], continueCursor: 'next', isDone: false })
    .mockResolvedValueOnce({ page: [{ id: 'a', year: 2025 }, { id: 'b' }], isDone: true });
  expect(await loadAllPhotoModels(load, () => false, progress)).toEqual([{ id: 'a', year: 2025 }, { id: 'b' }]);
  expect(load.mock.calls).toEqual([[null], ['next']]);
  expect(progress.mock.calls).toEqual([[1], [2]]);
});

it('yinelenen sayfa imlecinde sonsuz döngüye girmez', async () => {
  const load = vi.fn().mockResolvedValue({ page: [], continueCursor: 'same', isDone: false });
  await expect(loadAllPhotoModels(load, () => false, vi.fn())).rejects.toThrow('Katalog sayfaları');
  expect(load).toHaveBeenCalledTimes(2);
});

it('iptal edilen katalog taramasında kısmi sonuçları kullanmaz', async () => {
  const load = vi.fn().mockResolvedValue({ page: [{ id: 'a' }], continueCursor: 'next', isDone: false });
  expect(await loadAllPhotoModels(load, () => load.mock.calls.length > 0, vi.fn())).toEqual([]);
  expect(load).toHaveBeenCalledOnce();
});

const angles = ['ön', 'arka', 'sol', 'sağ'];
it('dört çekim tamamlanınca tek işlemle ve doğru sırada kaydeder', async () => {
  const commit = vi.fn(), progress = vi.fn();
  await capturePhotoSet(angles, async a => a + '.png', commit, () => false, progress);
  expect(commit.mock.calls).toEqual([[angles.map(a => a + '.png')]]);
  expect(progress.mock.calls.flat()).toEqual([1,2,3,4]);
});

it('çekim hatasında var olan fotoğrafları değiştirmez', async () => {
  const commit = vi.fn();
  const capture = vi.fn().mockResolvedValueOnce('ok').mockRejectedValueOnce(new Error('kamera'));
  await expect(capturePhotoSet(angles, capture, commit, () => false, vi.fn())).rejects.toThrow('kamera');
  expect(commit).not.toHaveBeenCalled();
  expect(capture).toHaveBeenCalledTimes(2);
});

it.each([1,4])('%i fotoğraftan sonra iptal gelirse kaydı durdurur', async done => {
  const commit = vi.fn(), capture = vi.fn().mockResolvedValue('ok');
  await expect(capturePhotoSet(angles, capture, commit, () => capture.mock.calls.length >= done, vi.fn()))
    .rejects.toThrow('Çekim durduruldu');
  expect(commit).not.toHaveBeenCalled();
  expect(capture).toHaveBeenCalledTimes(done);
});

const image = new Blob(['test']);
it('yükleme yanıtındaki depolama kimliğini döndürür', async () => {
  const send = vi.fn().mockResolvedValue(Response.json({ storageId: 'storage-1' }));
  vi.stubGlobal('fetch', send);
  expect(await uploadBlobWithTimeout('/mock', image, 'image/png')).toBe('storage-1');
  expect(send).toHaveBeenCalledWith('/mock', expect.objectContaining({
    body: image, method: 'POST', headers: { 'Content-Type': 'image/png' }
  }));
});

it('dosya yükleme hatasında HTTP kodunu korur', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 413 })));
  await expect(uploadBlobWithTimeout('/mock', image, 'image/png')).rejects.toThrow('HTTP 413');
});

it('hatalı biçimdeki depolama kimliğini kabul etmez', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ storageId: 1 })));
  await expect(uploadBlobWithTimeout('/mock', image, 'image/png')).rejects.toThrow('Depolama kimliği');
});

it('süresi geçen yüklemeyi gerçekten iptal eder ve zamanlayıcıyı kaldırır', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('fetch', (_: string, { signal }: RequestInit) => new Promise((_, reject) =>
    signal!.addEventListener('abort', () => reject(Object.assign(new Error(), { name: 'AbortError' })))));
  const result = expect(uploadBlobWithTimeout('/mock', image, 'image/png', 100)).rejects.toThrow('zaman aşımı');
  await vi.advanceTimersByTimeAsync(100);
  await result;
  expect(vi.getTimerCount()).toBe(0);
});
