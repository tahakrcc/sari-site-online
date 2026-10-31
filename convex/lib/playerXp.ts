import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { applyXp } from './xp';
import { patchPlayerWithMetrics } from './metrics';

type XpAward = { reason: string; label: string; amount: number };
type XpResult = ReturnType<typeof applyXp>;
type PlayerPatch = Partial<Doc<'players'>>;

// Oyuncu XP'sini uygular. Ortak yazma yardımcısı galeri ticari gelişimini
// satış/itibar değişimlerinden türetir; oyuncu seviyesi galeri tier'ını artırmaz.
//
// `extra` doğrudan bir patch nesnesi ya da XP sonucunu alan bir fonksiyon
// olabilir; verdiği alanlar XP alanlarının üzerine yazar (ör. avatar kilidi
// açılışları XP sonucunu genişletir).
export async function applyXpAndPatch(
  ctx: MutationCtx,
  player: Doc<'players'>,
  awards: XpAward[],
  extra: PlayerPatch | ((xpRes: XpResult) => PlayerPatch) = {},
): Promise<XpResult> {
  const xpRes = applyXp(player, awards);
  const overrides = typeof extra === 'function' ? extra(xpRes) : extra;
  await patchPlayerWithMetrics(ctx, player, { ...xpRes, ...overrides });
  return xpRes;
}
