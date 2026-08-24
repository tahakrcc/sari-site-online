// @vitest-environment node
import { describe, expect, it } from 'vitest';

import { decodeImage } from './imageProcessing';

const MINIMAL_PNG_BASE64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Y9Zk7sAAAAASUVORK5CYII=';

describe('server image decoding', () => {
  it('decodes a real minimal PNG fixture', async () => {
    const bytes = Buffer.from(MINIMAL_PNG_BASE64, 'base64');
    await expect(decodeImage(new Blob([bytes], { type: 'image/png' }))).resolves.toEqual({
      contentType: 'image/png', width: 1, height: 1,
    });
  });

  it('rejects MIME-spoofed bytes', async () => {
    await expect(decodeImage(new Blob(['not a png'], { type: 'image/png' }))).rejects.toThrow('içeriği');
  });
});
