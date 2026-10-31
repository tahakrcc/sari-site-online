import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { selectBrokerageScene } from './brokerageBackdrop';

// Exercise the real Metro manifest without asking Node to import binary assets.
const manifest: Record<string, any> = {};
const source = readFileSync(resolve('components/brokerage/brokerage-assets.ts'), 'utf8');
runInNewContext(ts.transpileModule(source, {compilerOptions: {module: ts.ModuleKind.CommonJS}}).outputText, {
  exports: manifest,
  require: (path: string) => resolve(path.replace(/^@\//, '')),
});

describe('all seller full-scene anger assets', () => {
  for (const seller of ['murat', 'emre', 'kemal', 'selim', 'hasan', 'orhan']) {
    it(`${seller}: ships a decodable portrait matching the neutral framing ratio`, async () => {
      const base = manifest.brokerageFullScenes[seller];
      const angry = manifest.brokerageFullSceneExpressions[seller].angry;
      expect(angry).not.toBe(base);
      const [a, b] = await Promise.all([sharp(base).metadata(), sharp(angry).metadata()]);
      expect(b.format).toBe('webp');
      expect(b.height!).toBeGreaterThan(b.width!);
      expect(Math.abs(a.width! / a.height! - b.width! / b.height!)).toBeLessThan(0.01);
      await sharp(angry).raw().toBuffer();
    });
    it(`${seller}: switches to anger, returns to neutral, recovers from a failed expression`, () => {
      const base = manifest.brokerageFullScenes[seller];
      const angry = manifest.brokerageFullSceneExpressions[seller].angry;
      const fallback = manifest.brokerageFallback;
      expect(selectBrokerageScene(base, angry, fallback, new Set())).toBe(angry);
      expect(selectBrokerageScene(base, undefined, fallback, new Set())).toBe(base);
      expect(selectBrokerageScene(base, angry, fallback, new Set([angry]))).toBe(base);
    });
  }
});
