import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppModal } from '@/components/ui/AppModal';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { colors } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { errorMessage } from '@/lib/errors';
import type { GalleryBuildingProduct } from '@/shared/galleryBuildingUpgrades';
import { galleryCustomizationById } from '@/data/galleryCustomizations';
import { usePlayerStore } from '@/store/player';
import { GalleryStoreCard } from '@/components/gallery/GalleryStoreCard';

const annex = galleryCustomizationById('annex')!;
export function GalleryBuildingUpgrades({ onSelectVehicle, onOpenAnnex, onToggleAnnex, onPreviewBuilding }: { onSelectVehicle: () => void; onOpenAnnex: () => void; onToggleAnnex: () => void; onPreviewBuilding: (kind: GalleryBuildingProduct | 'annex') => void }) {
  const gallery = usePlayerStore(state => state.player.gallery);
  const annexOwned = gallery?.ownedCustomizationIds?.includes('annex') ?? false;
  const annexEquipped = gallery?.equippedCustomizationIds?.includes('annex') ?? false;
  const annexAvailable = (gallery?.benefits?.tier ?? 1) >= annex.minimumTier;
  const data = useQuery(api.galleryUpgrades.buildingOffers, {});
  const purchase = useMutation(api.galleryUpgrades.purchaseBuilding);
  const [selected, setSelected] = useState<GalleryBuildingProduct | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const lock = useRef(false);
  const item = data?.items.find(item => item.kind === selected);
  const close = () => { if (!lock.current) setSelected(null); };
  const buy = async () => {
    if (lock.current || !item || !data || item.owned || item.requirement || data.balance < item.price) return;
    lock.current = true; setBusy(true); setMessage('');
    try {
      const changed = await purchase({ kind: item.kind });
      setMessage(changed ? 'Satın alındı.' : 'Bu geliştirme zaten satın alınmış.');
      setSelected(null);
    } catch (error) { setMessage(errorMessage(error)); }
    finally { lock.current = false; setBusy(false); }
  };
  if (!data) return <Text style={styles.copy}>{data === undefined ? 'Bina bilgileri yükleniyor…' : 'Önce galeri kurmalısın.'}</Text>;
  return <View style={styles.list}>
    <Text style={styles.balance}>Binanı büyüt · {data.floorCount} kat · Kullanılabilir bakiye: {formatPrice(data.balance)}</Text>
    <GalleryStoreCard
      title={`1 · ${annex.title}`}
      category={`Bina · Galeri kademesi ${annex.minimumTier}+`}
      description={annex.description}
      price={annexOwned ? 'SATIN ALINDI' : formatPrice(annex.price)}
      active={annexEquipped}
      actionLabel={!annexAvailable ? 'KADEME 2 GEREKLİ' : annexOwned ? annexEquipped ? 'KALDIR' : 'KULLAN' : 'SATIN AL'}
      actionDisabled={!annexAvailable}
      onPreview={() => onPreviewBuilding('annex')}
      onAction={annexOwned ? onToggleAnnex : onOpenAnnex}
    />
    {data.items.map(offer => <GalleryStoreCard
      key={offer.kind}
      title={`${offer.kind === 'floor-2' ? '2' : offer.kind === 'floor-3' ? '3' : '4'} · ${offer.title}`}
      category={offer.kind === 'garage' ? 'Bina · 1 araçlık sergi' : 'Bina · Dış görünüm'}
      description={offer.kind === 'garage' ? 'Yan binadaki özel garajda bir aracını sergile.' : 'Ana bina ve açık yan bina birlikte yükselir. Araç ve ilan kapasitesi değişmez.'}
      price={offer.owned ? 'SATIN ALINDI' : formatPrice(offer.price)}
      actionLabel={offer.owned ? offer.kind === 'garage' ? 'ARAÇ SEÇ' : 'SATIN ALINDI' : offer.requirement === 'annex' ? 'YAN BİNA GEREKLİ' : offer.requirement === 'floor-2' ? 'İKİNCİ KAT GEREKLİ' : 'SATIN AL'}
      actionDisabled={busy || (offer.owned && offer.kind !== 'garage') || !!offer.requirement}
      onPreview={() => onPreviewBuilding(offer.kind)}
      onAction={offer.owned && offer.kind === 'garage' ? onSelectVehicle : () => { setMessage(''); setSelected(offer.kind); }}
    />)}
    {message ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{message}</Text> : null}
    {item && <AppModal transparent animationType="fade" onRequestClose={close}>
      <ModalScrollArea style={styles.backdrop}><View accessibilityViewIsModal style={styles.card}>
        <Text style={styles.title}>{item.title}</Text>
        <Text style={styles.copy}>{item.kind === 'garage' ? 'Yan binanın garajında bir aracını sergileyebilirsin. Yan bina görünür olmalıdır.' : 'Ana bina ve satın aldığın yan bina birlikte yükselir. Araç ve ilan kapasitesi değişmez.'}</Text>
        <Text style={styles.title}>{formatPrice(item.price)} oyun parası</Text>
        <Text style={styles.copy}>Bakiyen: {formatPrice(data.balance)}</Text>
        {message ? <Text accessibilityLiveRegion="polite" style={styles.copy}>{message}</Text> : null}
        <Pressable accessibilityRole="button" disabled={busy || item.owned || !!item.requirement || data.balance < item.price} style={[styles.button, (busy || item.owned || !!item.requirement || data.balance < item.price) && styles.disabled]} onPress={() => void buy()}><Text style={styles.buttonText}>{busy ? 'İşleniyor…' : item.owned ? 'Satın alındı' : item.requirement ? 'Önce gerekli geliştirmeyi al' : data.balance < item.price ? 'Yetersiz bakiye' : 'Onayla ve satın al'}</Text></Pressable>
        <Pressable accessibilityRole="button" disabled={busy} onPress={close} style={styles.button}><Text style={styles.buttonText}>Vazgeç</Text></Pressable>
      </View></ModalScrollArea>
    </AppModal>}
  </View>;
}
const styles = StyleSheet.create({
  list: { gap: 10 },
  card: { padding: 16, gap: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16 },
  balance: { color: colors.ink, fontSize: 12, fontWeight: '700' },
  title: { fontSize: 14, fontWeight: '800', color: colors.ink }, copy: { fontSize: 12, color: colors.muted },
  button: { minHeight: 44, padding: 12, justifyContent: 'center', alignItems: 'center', borderWidth: 1, borderColor: colors.brandBlue },
  buttonText: { color: colors.brandBlue, fontSize: 13, fontWeight: '700', textAlign: 'center' }, disabled: { opacity: .45 },
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,.55)' },
});
