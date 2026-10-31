// @vitest-environment node
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { ENVIRONMENT_MAP_SCRIPT } from './environmentMapScript';
it.each([false, true])('disposes temporary GPU resources when generation fails=%s', fail => {
  const roomDispose = vi.fn(), generatorDispose = vi.fn(), textureDispose = vi.fn();
  const texture = { dispose: textureDispose };
  const context: any = {
    T: { PMREMGenerator: class { fromScene() { if (fail) throw new Error('gpu'); return { texture }; } dispose() { generatorDispose(); } } },
    Room: class { dispose() { roomDispose(); } }, renderer: {},
  };
  runInNewContext(ENVIRONMENT_MAP_SCRIPT, context);
  for (let i = 0; i < 1000; i++) {
    if (fail) expect(() => context.createEnvironmentMap(context.T, context.Room, context.renderer)).toThrow('gpu');
    else expect(context.createEnvironmentMap(context.T, context.Room, context.renderer)).toBe(texture);
  }
  expect(roomDispose).toHaveBeenCalledTimes(1000);
  expect(generatorDispose).toHaveBeenCalledTimes(1000);
  expect(textureDispose).not.toHaveBeenCalled();
});
