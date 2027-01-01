import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { getFunctionName } from 'convex/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { TkChests } from '../pages/TkChests';
import { TkCollectibles } from '../pages/TkCollectibles';
import { AddModel } from '../pages/AddModel';

const state = vi.hoisted(() => ({ capabilities: undefined as string[] | undefined, reads: [] as string[] }));
vi.mock('convex/react', () => ({
  useQuery(ref: Parameters<typeof getFunctionName>[0], args: unknown) {
    if (args === 'skip') return undefined;
    const path = getFunctionName(ref);
    state.reads.push(path);
    if (path === 'releaseFeatures:publicState') {
      const base = { brokerage: true, battlePass: true, tkEvent: true };
      return state.capabilities ? { ...base, capabilities: state.capabilities } : base;
    }
    return [];
  },
  usePaginatedQuery(ref: Parameters<typeof getFunctionName>[0]) {
    return {
      status: 'Exhausted',
      results: getFunctionName(ref) === 'tkOffers:adminListPaged' ? [{
        id: 'item', name: 'Klasik', stock: 10, price: 5, sold: 1, requiredSeals: 0, collectibleOnly: true,
      }] : [],
    };
  },
  useConvex: () => ({}), useAction: () => vi.fn(), useMutation: () => vi.fn(),
}));

beforeEach(() => { state.capabilities = undefined; state.reads.length = 0; });

it('renders old catalog rows and only supported controls on the live response', () => {
  const chests = renderToStaticMarkup(createElement(TkChests));
  expect(chests).toContain('TK Sandıkları');
  expect(chests).not.toMatch(/Gizemli Garaj|sandık garantileri|Sandık ek ödülleri/);
  const offers = renderToStaticMarkup(createElement(TkCollectibles));
  expect(offers).toContain('Klasik');
  expect(offers).not.toContain('Düzenle');
  renderToStaticMarkup(createElement(AddModel));
  expect(state.reads).not.toContain('tkChests:garages');
  expect(state.reads).not.toContain('vehicleAudio:get');
});

it('keeps local garage management and chest rewards available on newer servers', () => {
  state.capabilities = ['mysteryGarages', 'chestOdds', 'chestBonuses'];
  const chests = renderToStaticMarkup(createElement(TkChests));
  expect(chests).toContain('Gizemli Garajlar');
  expect(chests).toContain('Sandık ek ödülleri');
  expect(state.reads).toContain('tkChests:garages');
});
