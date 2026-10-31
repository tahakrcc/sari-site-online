export type OfferInboxGroup = 'active' | 'resolved' | 'accepted';

export const offerInboxGroup = (status: string): OfferInboxGroup =>
  status === 'pending' || status === 'countered' ? 'active'
    : status === 'accepted' ? 'accepted' : 'resolved';

type OrderedOffer = { id: string; updatedAt: string };
type OfferLane<T extends OrderedOffer> = { items: T[]; hasMore: boolean };

// Her açık imlecin son satırından daha eski kayıtlar başka imleçten sonradan
// gelebilir. Yalnızca kesin sırası bilinen öneki göster; yeni sayfalar alta eklenir.
export function stableOfferPrefix<T extends OrderedOffer>(lanes: OfferLane<T>[]): T[] {
  const openTailTimes = lanes.filter((lane) => lane.hasMore).map((lane) =>
    lane.items.length ? lane.items[lane.items.length - 1].updatedAt : null);
  const frontier = openTailTimes.includes(null)
    ? null
    : openTailTimes.length ? openTailTimes.reduce((latest, time) => time! > latest! ? time : latest) : undefined;
  const unique = new Map<string, T>();
  for (const lane of lanes) for (const offer of lane.items) {
    if (frontier === null || (frontier !== undefined && offer.updatedAt <= frontier)) continue;
    unique.set(offer.id, offer);
  }
  return [...unique.values()].sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt) || b.id.localeCompare(a.id));
}

export function orderedOfferInbox<T extends OrderedOffer>(
  active: OfferLane<T>[], resolved: OfferLane<T>[], accepted: OfferLane<T>[],
  includeResolved: boolean, includeAccepted: boolean,
): T[] {
  const ordered = [
    ...stableOfferPrefix(active),
    ...(includeResolved ? stableOfferPrefix(resolved) : []),
    ...(includeAccepted ? stableOfferPrefix(accepted) : []),
  ];
  const seen = new Set<string>();
  return ordered.filter((offer) => {
    if (seen.has(offer.id)) return false;
    seen.add(offer.id);
    return true;
  });
}
