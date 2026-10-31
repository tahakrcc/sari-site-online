import { beforeEach, expect, it, vi } from 'vitest';
const image = vi.hoisted(() => ({
  size: vi.fn(), resize: vi.fn(), render: vi.fn(), save: vi.fn(),
  releaseContext: vi.fn(), releaseImage: vi.fn(),
}));
vi.mock('react-native', () => ({ Image: { getSize: image.size } }));
vi.mock('expo-image-manipulator', () => ({
  SaveFormat: { JPEG: 'jpeg' },
  ImageManipulator: { manipulate: () => ({ resize: image.resize, renderAsync: image.render, release: image.releaseContext }) },
}));
import { prepareListingImage } from './listingImage';
beforeEach(() => {
  vi.resetAllMocks();
  image.size.mockResolvedValue({ width: 4000, height: 3000 });
  image.render.mockResolvedValue({ saveAsync: image.save, release: image.releaseImage });
  image.save.mockResolvedValue({ uri: 'file://prepared.jpg' });
});
it('releases both native resources after each of 1000 successful preparations', async () => {
  for (let i = 0; i < 1000; i++) {
    await expect(prepareListingImage(`file://${i}.jpg`)).resolves.toEqual({ uri: 'file://prepared.jpg', contentType: 'image/jpeg' });
    expect(image.releaseContext).toHaveBeenCalledTimes(i + 1);
    expect(image.releaseImage).toHaveBeenCalledTimes(i + 1);
  }
  expect(image.resize).toHaveBeenCalledWith({ width: 1600, height: 1200 });
});
it.each(['size', 'resize', 'render', 'save'] as const)('releases acquired resources on %s failure', async stage => {
  const error = new Error(stage);
  if (stage === 'resize') image.resize.mockImplementation(() => { throw error; });
  else image[stage].mockRejectedValue(error);
  await expect(prepareListingImage('file://broken.jpg')).rejects.toBe(error);
  expect(image.releaseContext).toHaveBeenCalledOnce();
  expect(image.releaseImage).toHaveBeenCalledTimes(stage === 'save' ? 1 : 0);
});
it('keeps resources until saving finishes', async () => {
  let finish!: (value: { uri: string }) => void;
  image.save.mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const result = prepareListingImage('file://slow.jpg');
  await vi.waitFor(() => expect(image.save).toHaveBeenCalledOnce());
  expect(image.releaseContext).not.toHaveBeenCalled();
  expect(image.releaseImage).not.toHaveBeenCalled();
  finish({ uri: 'file://done.jpg' });
  await result;
  expect(image.releaseContext).toHaveBeenCalledOnce();
  expect(image.releaseImage).toHaveBeenCalledOnce();
});
