import { beforeEach, expect, it, vi } from 'vitest';
import { getFunctionName } from 'convex/server';

const h = vi.hoisted(() => ({ slots: [] as any[], cursor: 0,
  quote: {} as any, dialogue: {} as any, declaration: {} as any,
  inspection: null as any, mutation: vi.fn(), alert: vi.fn() }));
vi.mock('react', () => ({
  useRef: (value: unknown) => { const i = h.cursor++; return h.slots[i] ??= { current: value }; },
  useState: (value: unknown) => { const i = h.cursor++; h.slots[i] ??= { value };
    return [h.slots[i].value, (next: unknown) => { h.slots[i].value = next; }]; },
  useEffect: () => {},
}));
vi.mock('react-native', () => ({ View: 'View', ScrollView: 'ScrollView', StyleSheet: { create: (styles: unknown) => styles } }));
vi.mock('react-native-keyboard-controller', () => ({ KeyboardAwareScrollView: 'KeyboardAwareScrollView' }));
vi.mock('convex/react', () => ({ useConvex: () => ({ mutation: h.mutation }),
  useQuery: (ref: unknown) => {
    const name = getFunctionName(ref as never);
    if (name === 'brokerageSaleReports:quote') return h.quote;
    if (name === 'brokerageSales:currentDialogue') return h.dialogue;
    if (name === 'brokerageSales:currentDeclaration') return h.declaration;
    if (name === 'brokerageSales:currentInspection') return h.inspection;
    return undefined;
  } }));
vi.mock('expo-crypto', () => ({ randomUUID: () => 'sale_report_ui_request' }));
vi.mock('@/data/mock', () => ({ formatPrice: (value: number) => `${value} ₺` }));
vi.mock('@/lib/localizedAlert', () => ({ LocalizedAlert: { alert: h.alert } }));
vi.mock('@/components/ui/LocalizedText', () => ({ LocalizedText: 'Text' }));
vi.mock('@/components/ui/LocalizedTextInput', () => ({ LocalizedTextInput: 'Input' }));
vi.mock('./brokerage-backdrop', () => ({ BrokerageBackdrop: 'Backdrop' }));
vi.mock('./brokerage-speech', () => ({ BrokerageSpeech: 'Speech' }));
vi.mock('./brokerage-declaration', () => ({ BrokerageDeclaration: 'Declaration' }));
vi.mock('./brokerage-controls', () => ({ BrokerageButton: 'Button', BrokerageCard: 'Card',
  brokerageStyles: { sectionTitle: {}, muted: {}, body: {}, label: {}, error: {} } }));

import { BrokerageSaleDialogue } from './brokerage-sale-dialogue';

const sale = { id: 'sale-test', npcName: 'Murat', npcVisualKey: 'murat', locationName: 'Sanayi',
  vehicle: { brand: 'Aurin', model: 'A4' }, askingPrice: 1_000_000 } as any;
function render(online = true) { h.cursor = 0; return BrokerageSaleDialogue({ sale, online }); }
function nodes(tree: any): any[] { if (!tree || typeof tree !== 'object') return [];
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return [tree, ...nodes(tree.props?.children)]; }
function reportButton(tree: any) { return nodes(tree).find(node => node.type === 'Button'
  && String(node.props.children).includes('Kendi raporumu hazırlat'))?.props; }
async function flush() { for (let index = 0; index < 10; index++) await Promise.resolve(); }

beforeEach(() => {
  h.slots = []; h.cursor = 0; h.alert.mockReset(); h.mutation.mockReset()
    .mockResolvedValue({ sessionRevision: 4 });
  h.quote = { sessionRevision: 3, fee: 10_000, available: true, report: null };
  h.dialogue = { sessionRevision: 3, opening: 'Hoş geldin.', topic: 'opening',
    question: 'Aracı neden satıyorsun?', turns: [], maxTurns: 12 };
  h.declaration = { claimRevision: 1 }; h.inspection = null;
});

it('requires a separate confirmation before charging for the optional seller report', async () => {
  reportButton(render()).onPress();
  expect(h.alert).toHaveBeenCalledTimes(1);
  expect(h.mutation).not.toHaveBeenCalled();
  h.alert.mock.calls[0][2][1].onPress();
  await flush();
  expect(h.mutation).toHaveBeenCalledTimes(1);
  expect(h.mutation.mock.calls[0][1]).toMatchObject({ quotedFee: 10_000, confirmed: true });
});

it('does not submit a previously opened confirmation after connectivity is lost', () => {
  reportButton(render()).onPress();
  render(false);
  h.alert.mock.calls[0][2][1].onPress();
  expect(h.mutation).not.toHaveBeenCalled();
});

it('shows a completed report without offering another paid purchase', () => {
  h.quote.report = { id: 'report-test', fee: 10_000, observed: ['damageClass'],
    contradictions: [], unresolved: [], claimRevision: 1, createdAt: 1 };
  const tree = render();
  expect(reportButton(tree)).toBeUndefined();
  expect(nodes(tree).some(node => node.type === 'Text'
    && node.props.children === 'Kendi ekspertiz raporun hazır')).toBe(true);
});

it('uses one vehicle summary and separate tools in the full-screen encounter', () => {
  const tree = BrokerageSaleDialogue({ sale: { ...sale, status: 'negotiating' }, online: true, fullScreen: true });
  const all = nodes(tree);
  expect(all.filter(node => node.type === 'Text' && String(node.props.children).includes('Aurin'))).toHaveLength(1);
  expect(all.some(node => node.type === 'Card')).toBe(false);
  for (const label of ['Beyan', 'Fiyat', 'Geçmiş']) {
    expect(all.some(node => node.type === 'Button' && node.props.children === label)).toBe(true);
  }
});

it('shows the server-selected next question after a conversation turn', () => {
  const renderFull = () => {
    h.cursor = 0;
    return BrokerageSaleDialogue({ sale: { ...sale, status: 'negotiating' }, online: true, fullScreen: true });
  };
  expect(nodes(renderFull()).some(node => node.type === 'Text'
    && node.props.children === 'Aracı neden satıyorsun?')).toBe(true);
  h.dialogue = { ...h.dialogue, sessionRevision: 4, topic: 'mileage', question: 'Kaç kilometrede?',
    turns: [{ turn: 1, topic: 'opening', playerText: 'Satıyorum.', buyerText: 'Anladım.' }] };
  const next = nodes(renderFull());
  expect(next.some(node => node.type === 'Text' && node.props.children === 'Kaç kilometrede?')).toBe(true);
  expect(next.some(node => node.type === 'Text' && node.props.children === 'Aracı neden satıyorsun?')).toBe(false);
  expect(next.some(node => node.type === 'Text' && String(node.props.children).includes('Kilometre'))).toBe(true);
});

it('shows the exact spoken answer on the sale choice', () => {
  h.declaration = { claimRevision: 1, claim: { mileage: 140_000, paintedParts: [],
    replacedParts: [], damagedParts: [], damageClass: 'none', structuralCondition: 'intact',
    airbagStatus: 'original', enginePercent: 90, transmissionPercent: 90 } };
  h.dialogue = { ...h.dialogue, topic: 'mileage', question: 'Kilometre orijinal mi?' };
  const tree = BrokerageSaleDialogue({ sale: { ...sale, status: 'negotiating' }, online: true, fullScreen: true });
  expect(nodes(tree).some(node => node.type === 'Button'
    && String(node.props.children).includes('140.000 km'))).toBe(true);
});
