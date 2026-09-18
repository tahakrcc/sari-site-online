import type { Doc } from '../_generated/dataModel';
import { commissionAmount } from './gallery';

export const MAX_GALLERY_DEAL_CANCELLATION_FEE = 100_000;

export function galleryDealCancellationFee(
  deal: Pick<Doc<'galleryDeals'>, 'initiatedBy' | 'mode' | 'commissionRate' | 'price'>,
) {
  if (deal.initiatedBy !== 'seller' || deal.mode !== 'consignment') return 0;
  return deal.commissionRate
    ? Math.min(commissionAmount(deal.price, deal.commissionRate), MAX_GALLERY_DEAL_CANCELLATION_FEE)
    : 0;
}
