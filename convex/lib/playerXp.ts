import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { applyXp } from './xp';
import { syncListingGalleryFieldsOnLevelChange } from './galleryDenorm';
import { patchPlayerWithMetrics } from './metrics';

type XpAward = { reason: string; label: string; amount: number };
type XpResult = ReturnType<typeof applyXp>;
type PlayerPatch = Partial<Doc<'players'>>;

// XP'yi uygular, oyuncu belgesini yazar ve seviye değişimi galeri tier'ını da
// değiştirdiyse satıcının aktif ilanlarındaki denormalize galeri alanlarını
// tazeler. XP yazan bütün akışlar buradan geçmelidir; aksi hâlde Sv15/Sv25
// eşiğini geçen bir galerinin eski ilanları yanlış tier ile görünür.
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
  await syncListingGalleryFieldsOnLevelChange(ctx, player, xpRes.level);
  return xpRes;
}
