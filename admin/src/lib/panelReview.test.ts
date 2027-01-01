import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { getFunctionName } from 'convex/server';
import { beforeEach, expect, it, vi } from 'vitest';
import { Players } from '../pages/Players';
import { Support } from '../pages/Support';
import { Moderation } from '../pages/Moderation';
import { Feedback } from '../pages/Feedback';
import { Health } from '../pages/Health';
import { StorePurchases } from '../pages/StorePurchases';

const data = vi.hoisted(() => ({ rows: [] as unknown[], reads: [] as string[], status: 'Exhausted' }));
vi.mock('convex/react', () => ({
  useConvexConnectionState: () => ({ isWebSocketConnected: true }),
  useQuery(ref: Parameters<typeof getFunctionName>[0], args: unknown) {
    if (args === 'skip') return undefined;
    const name = getFunctionName(ref);
    if (name === 'releaseFeatures:publicState') return { capabilities: ['gamePresence'] };
    if (name === 'presence:onlineGameCount') return { count: 127, truncated: false };
    return undefined;
  },
  useMutation: () => vi.fn(),
  usePaginatedQuery(ref: Parameters<typeof getFunctionName>[0], args: { source?: string }) {
    data.reads.push(getFunctionName(ref));
    return { results: args.source === 'reports' ? [] : data.rows, status: data.status, loadMore: vi.fn() };
  },
}));
function render(component: (props: {}) => React.ReactElement) {
  return renderToStaticMarkup(createElement(MemoryRouter, {}, createElement(component, {})));
}
beforeEach(() => { data.reads.length = 0; data.status = 'Exhausted'; });

it('only subscribes to support metadata and never renders a preview or composer', () => {
  data.rows = [{ id: 'thread', playerId: 'p', playerName: 'Ada', username: 'ada', profileAvailable: true,
    updatedAt: 1, createdAt: 1, unreadCount: 2, status: 'open', lastMessage: { text: 'private preview' } }];
  const html = render(Support);
  expect(data.reads).toEqual(['support:panelThreadsPaged']);
  expect(html).toContain('/players/p');
  expect(html).toContain('@ada');
  expect(html).not.toMatch(/private preview|textarea|Yanıtla|Talebi Kapat/);
});

it('shows both parties and evidence without offering gallery deletion', () => {
  data.rows = [{ id: 'report', status: 'open', kind: 'gallery', title: 'Galeri', createdAt: 1,
    reporter: { id: 'a', username: 'ada' }, target: { id: 'b', username: 'ayse' }, evidence: 'Önceki galeri adı' }];
  const html = render(Moderation);
  expect(html).toContain('/players/a');
  expect(html).toContain('/players/b');
  expect(html).toContain('Önceki galeri adı');
  expect(html).toContain('uyarı gönder');
  expect(html).not.toContain('İlanı kaldır');
});

it('keeps searching on an empty intermediate page and renders TK and promotion awards', () => {
  data.rows = [];
  data.status = 'CanLoadMore';
  expect(render(StorePurchases)).not.toContain('Kayıt bulunamadı');
  data.rows = [{ id: 'tx', playerId: 'p', platform: 'ios', verifiedAt: 1, tkTokens: 125, coins: 0, bonusPromotionCount: 3, status: 'granted' }];
  data.status = 'Exhausted';
  const html = render(StorePurchases);
  expect(html).toContain('125 TK');
  expect(html).toContain('3 vitrin hakkı');
});

it('renders feedback and incident details with player links', () => {
  data.rows = [{ id: 'f', playerId: 'p', category: 'bug', comment: 'Örnek yorum', rating: 5, createdAt: 1 }];
  expect(render(Feedback)).toContain('Örnek yorum');
  data.rows = [{ _id: 'e', playerId: 'p', stack: 'örnek iz', context: 'test', firstSeenAt: 1, lastSeenAt: 1 }];
  const html = render(Health);
  expect(html).toContain('örnek iz');
  expect(html).toContain('/players/p');
  expect(html).toContain('Çözüldü');
});

it('shows the game-wide count independently of the loaded player page', () => {
  data.rows = [];
  const html = render(Players);
  expect(html).toContain('127 oyuncu çevrimiçi');
  expect(html).toContain('0 kayıt yüklendi');
});
