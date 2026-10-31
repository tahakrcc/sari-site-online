import { useCallback, useRef, useState } from 'react';

import { useGalleryDealMutations } from '@/hooks/api/useGalleryDeals';
import { formatPrice } from '@/data/mock';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { notifyActionError } from '@/lib/errors';

type WithdrawableGalleryDeal = {
  id: string;
  cancellationFee: number;
};

export function useWithdrawGalleryDeal() {
  const { respondToGalleryDeal } = useGalleryDealMutations();
  const [busyDealId, setBusyDealId] = useState<string | null>(null);
  const busyDealIdRef = useRef<string | null>(null);

  const withdraw = useCallback((deal: WithdrawableGalleryDeal, onSuccess?: () => void) => {
    if (busyDealIdRef.current) return;
    const message = deal.cancellationFee > 0
      ? `${formatPrice(deal.cancellationFee)} iptal komisyonu bakiyenden galeriye aktarılacak. Kullanılabilir bakiyen yetersizse teklif geri çekilemez.`
      : 'Bu teklif ücret kesilmeden geri çekilecek.';
    Alert.alert('Galeri teklifini geri çek', message, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Geri Çek',
        style: 'destructive',
        onPress: () => {
          if (busyDealIdRef.current) return;
          busyDealIdRef.current = deal.id;
          setBusyDealId(deal.id);
          void respondToGalleryDeal({ dealId: deal.id as any, action: 'cancel' })
            .then((outcome) => {
              if (outcome === 'expired') Alert.alert('Teklifin süresi doldu', 'Araç serbest bırakıldı ve ücret kesilmedi.');
              else onSuccess?.();
            })
            .catch((error) => notifyActionError('Galeri teklifi geri çekilemedi', error))
            .finally(() => {
              busyDealIdRef.current = null;
              setBusyDealId(null);
            });
        },
      },
    ]);
  }, [respondToGalleryDeal]);

  return { busyDealId, withdraw };
}
