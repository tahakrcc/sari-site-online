import { describe, expect, it, vi } from 'vitest';
import { capturePhotoSet, loadAllPhotoModels } from '../admin/src/lib/catalogPhotoBatch';

describe('catalog photo refresh', () => {
  it('loads beyond the first forty and removes duplicate ids', async () => {
    const first = Array.from({length: 40}, (_, i) => ({ id: String(i) }));
    const load = vi.fn().mockResolvedValueOnce({page:first,isDone:false,continueCursor:'next'})
      .mockResolvedValueOnce({page:[first[0],{id:'40'}],isDone:true,continueCursor:''});
    const result = await loadAllPhotoModels(load, () => false, () => {});
    expect(result).toHaveLength(41);
    expect(load.mock.calls).toEqual([[null], ['next']]);
  });
  it('does not return a partial catalog when loading is cancelled', async () => {
    let stopped = false;
    expect(await loadAllPhotoModels(async () => ({ page:[{id:'1'}],isDone:false,continueCursor:'next' }),
      () => stopped, () => {stopped = true;})).toEqual([]);
  });
  it('rejects a repeated pagination cursor instead of looping', async () => {
    await expect(loadAllPhotoModels(async () => ({page:[],isDone:false,continueCursor:'same'}), () => false, () => {})).rejects.toThrow('Katalog');
  });
  it('preserves old photos when the third upload fails', async () => {
    const commit = vi.fn();
    await expect(capturePhotoSet(['a','b','c','d'], async angle => {
      if (angle === 'c') throw new Error('upload failed');
      return angle;
    }, commit, () => false, () => {})).rejects.toThrow('upload failed');
    expect(commit).not.toHaveBeenCalled();
  });
  it('replaces the set once after all four validated uploads', async () => {
    const commit = vi.fn();
    await capturePhotoSet(['a','b','c','d'], async a => a, commit, () => false, () => {});
    expect(commit).toHaveBeenCalledExactlyOnceWith(['a','b','c','d']);
  });
  it('does not replace photos if stopped during the last upload', async () => {
    const commit = vi.fn(); let stopped = false;
    await expect(capturePhotoSet(['a','b','c','d'], async a => {if(a === 'd') stopped = true; return a;}, commit, () => stopped, () => {})).rejects.toThrow('durduruldu');
    expect(commit).not.toHaveBeenCalled();
  });
});
