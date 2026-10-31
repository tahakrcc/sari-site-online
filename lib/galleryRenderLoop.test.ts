import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';

it('draws on changes, drains damping frames and pauses when hidden', () => {
  const source = readFileSync('components/3d/WebViewGalleryViewer.tsx', 'utf8');
  const code = source.slice(source.indexOf('let renderFrame = null;'), source.indexOf('window.__capture='));
  const frames = new Map<number, () => void>();
  const events: Record<string, () => void> = {};
  let id = 0;
  let damping = 0;
  const render = vi.fn();
  const document = { hidden: false, addEventListener: (name: string, fn: () => void) => { events[name] = fn; } };
  const context = {
    document, scene: {}, camera: {}, renderer: { render },
    controls: {
      addEventListener: (name: string, fn: () => void) => { events[name] = fn; },
      update: () => { if (damping-- > 0) events.change(); },
    },
    requestAnimationFrame: (fn: () => void) => { frames.set(++id, fn); return id; },
    cancelAnimationFrame: (key: number) => frames.delete(key),
  };
  runInNewContext(code, context);
  const tick = () => { const pending = [...frames.values()]; frames.clear(); pending.forEach((fn) => fn()); };
  expect(frames.size).toBe(0);
  damping = 2;
  events.change(); events.change();
  expect(frames.size).toBe(1);
  tick(); tick(); tick();
  expect(render).toHaveBeenCalledTimes(3);
  expect(frames.size).toBe(0);
  events.change();
  document.hidden = true;
  events.visibilitychange();
  events.change();
  expect(frames.size).toBe(0);
  document.hidden = false;
  events.visibilitychange();
  tick();
  expect(render).toHaveBeenCalledTimes(4);
});
