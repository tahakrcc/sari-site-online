import { Id } from '../_generated/dataModel';
import { MutationCtx } from '../_generated/server';
import { enqueueGalleryFollowerFanout } from './notificationFanout';

// Galeri takipçilerine yapılan duyurular ana mutation'da alıcı taramaz.
// Kalıcı fan-out işi 50'lik sayfalarla tüm takipçilere ulaşır.
export async function notifyGalleryFollowers(
  ctx: MutationCtx,
  galleryOwnerId: Id<'players'>,
  payload: {
    title: string;
    message: string;
    listingGameId?: string;
    vehicleGameId?: string;
  },
) {
  await enqueueGalleryFollowerFanout(ctx, galleryOwnerId, payload);
  const gallery = await ctx.db.get(galleryOwnerId);
  return gallery?.followerCount ?? 0;
}
