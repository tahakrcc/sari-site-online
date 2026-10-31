import { useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { useReducedMotion } from 'react-native-reanimated';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useSafeRouter } from '@/lib/navigation';
import { errorMessage } from '@/lib/errors';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';
import { ChestImage } from '@/components/tk/ChestArtwork';

const coin = require('@/assets/images/currencies/tk-token.png');
const seal = require('@/assets/images/currencies/tk-weekly-seal.png');

type InventoryChest = { id: string; tier: 'city' | 'garage' | 'prestige'; level?: number; source?: 'shop' | 'battle_pass' | 'rewarded_ad'; pending?: boolean };

function InventoryChestSlot({ chest, index, onPress }: { chest?: InventoryChest; index: number; onPress: () => void }) {
  const reducedMotion = useReducedMotion();
  if (!chest) return <View accessibilityLabel={`${index + 1}. boş sandık yuvası`} style={styles.inventorySlot}>
    <View style={styles.emptySlotShape}><Ionicons name="cube-outline" size={30} color="#C9BEA8" /></View>
  </View>;
  const name = chest.tier === 'city' ? 'ŞEHİR' : chest.tier === 'garage' ? 'GARAJ' : 'PRESTİJ';
  return <Pressable accessibilityRole="button" accessibilityLabel={`${index + 1}. yuva, ${name} sandığı. Açmak için dokun`}
    onPress={onPress} style={[styles.inventorySlot, styles.filledSlot]}>
    <Animated.View pointerEvents="none" style={reducedMotion ? undefined : {
      animationName: { from: { transform: [{ scale: 1 }] }, to: { transform: [{ scale: 1.04 }] } },
      animationDuration: 1100,
      animationIterationCount: 'infinite',
      animationDirection: 'alternate',
      animationTimingFunction: 'ease-in-out',
    }}>
      <ChestImage tier={chest.tier} size={82} />
    </Animated.View>
    <Text style={styles.slotName}>{name}</Text>
    <Text style={styles.slotLevel}>{chest.pending ? 'AÇILIŞI SÜRDÜR' : 'AÇMAYA HAZIR'}</Text>
  </Pressable>;
}

export default function TkShopScreen() {
  const router = useSafeRouter();
  const refreshKey = useMinuteNow();
  const releaseFeatures = useQuery(api.releaseFeatures.publicState, {});
  const summary = useQuery(api.tkShop.summary, { refreshKey });
  const chests = useQuery(api.tkChests.catalog, {});
  const cityAdStatus = useQuery(api.tkChests.dailyAdStatus, {
    refreshDay: new Date(refreshKey).toISOString().slice(0, 10),
  });
  const pendingChest = useQuery(api.tkChests.pending, {});
  const earnedChests = useQuery(api.battlePass.chestInventory, {});
  const inventoryChests: InventoryChest[] = [
    ...(pendingChest ? [{ id: pendingChest.inventoryId ?? pendingChest.requestId, tier: pendingChest.tier, pending: true }] : []),
    ...(earnedChests ?? []).map(chest => ({ id: chest.id, tier: chest.tier, level: chest.level, source: chest.source })),
  ];
  const inventorySlots = Array.from({ length: Math.max(3, inventoryChests.length) }, (_, index) => inventoryChests[index]);
  const offers = usePaginatedQuery(
    api.tkShop.offerCatalogPaged,
    summary?.enabled ? { refreshKey } : 'skip',
    { initialNumItems: 20 },
  );
  const vehicles = usePaginatedQuery(
    api.tkShop.vehicleCatalogPaged,
    summary?.enabled ? { refreshKey } : 'skip',
    { initialNumItems: 20 },
  );
  const items = [...offers.results, ...vehicles.results].filter(item => item.available);
  const buy = useMutation(api.tkShop.buy);
  const buyOffer = useMutation(api.tkShop.buyOffer);
  const [busy, setBusy] = useState<string | null>(null);
  const openInventoryChest = (chest: InventoryChest) => {
    if (pendingChest && (pendingChest.inventoryId ?? pendingChest.requestId) !== chest.id) {
      Alert.alert('Önce açılışı tamamla', 'Yarım kalan sandığını açıp ödülünü garaja ekle.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Açılışa dön', onPress: () => router.push(`/tk-chest?tier=${pendingChest.tier}${pendingChest.inventoryId ? `&inventoryId=${pendingChest.inventoryId}` : ''}&autoOpen=1` as Href) },
      ]);
      return;
    }
    const name = chest.tier === 'city' ? 'Şehir' : chest.tier === 'garage' ? 'Garaj' : 'Prestij';
    const href = `/tk-chest?tier=${chest.tier}${chest.pending && !pendingChest?.inventoryId ? '' : `&inventoryId=${chest.id}`}&autoOpen=1` as Href;
    if (chest.pending) { router.push(href); return; }
    Alert.alert(`${name} Sandığı`, 'Sandık açılsın mı?', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Aç', onPress: () => router.push(href) },
    ]);
  };
  const confirm = (gameId: string, offerId: Id<'tkShopOffers'> | undefined, name: string, price: number) => {
    Alert.alert('Koleksiyon aracı', `${name} için ${price} TK Jetonu harcansın mı?`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Satın al', onPress: async () => {
        if (busy) return;
        setBusy(gameId);
        try {
          if (offerId) {
            const result = await buyOffer({ offerId });
            Alert.alert('Araç garajında', `${name} ${result.serialNumber} koleksiyonuna eklendi. Kalan bakiyen ${result.balance} TK.`);
          } else {
            const result = await buy({ vehicleGameId: gameId });
            Alert.alert('Araç garajında', `${name} koleksiyonuna eklendi. Kalan bakiyen ${result.balance} TK.`);
          }
        } catch (error) { Alert.alert('Satın alınamadı', errorMessage(error, 'Lütfen tekrar dene.')); }
        finally { setBusy(null); }
      } },
    ]);
  };
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="TK Koleksiyon Mağazası" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <Image source={coin} style={styles.heroCoin} />
        <View><Text style={styles.label}>TK JETONU</Text><Text style={styles.balance}>{summary?.balance ?? 0}</Text></View>
        <Pressable accessibilityRole="button" accessibilityLabel={releaseFeatures?.tkEvent ? 'Mühürlerini gör ve TK Jetonuna çevir' : 'Mühür sayısı'} disabled={!releaseFeatures?.tkEvent} onPress={() => router.push('/tk-event' as Href)} style={styles.seals}><Image source={seal} style={styles.sealImage} resizeMode="contain" /><Text style={styles.sealCount}>{summary?.seals ?? 0}</Text><Text style={styles.sealLabel}>{releaseFeatures?.tkEvent ? 'MÜHÜR ›' : 'MÜHÜR'}</Text></Pressable>
      </View>
      {chests?.length ? <View style={styles.chestSection}>
        <Text style={styles.chestHeading}>SANDIKLAR</Text>
        {chests.map(chest => {
          const cityAdLoading = chest.tier === 'city' && cityAdStatus === undefined;
          const cityAdAvailable = chest.tier === 'city' && cityAdStatus?.usedToday === false;
          const offerLabel = cityAdLoading ? 'Günlük reklam hakkı yükleniyor'
            : cityAdAvailable ? 'Reklam izle' : `${chest.price} TK`;
          return <Pressable key={chest.tier} accessibilityRole="button" accessibilityLabel={`${chest.name}, ${offerLabel}. Olasılıkları gör`}
          onPress={() => router.push(`/tk-chest?tier=${chest.tier}` as Href)} style={[styles.chestCard, chest.tier === 'garage' && styles.chestGarage, chest.tier === 'prestige' && styles.chestPrestige]}>
          <View style={styles.chestIcon}><ChestImage tier={chest.tier} artworkUrl={chest.artworkUrl} size={56} /></View>
          <View style={styles.chestCopy}><Text style={styles.chestName}>{chest.name}</Text></View>
          <View style={styles.chestPrice}>{cityAdLoading || cityAdAvailable
            ? <Text style={styles.chestAdText}>{cityAdLoading ? '…' : 'REKLAM İZLE'}</Text>
            : <View style={styles.chestPriceAmount}><Image source={coin} style={styles.chestCoin} />
                <Text style={styles.chestPriceText}>{chest.price}</Text></View>}
            <Ionicons name="chevron-forward" size={16} color="#F0D79B" /></View>
        </Pressable>;
        })}
      </View> : null}
      <View style={styles.inventorySection}>
        <View style={styles.inventoryHeadingRow}>
          <Text style={styles.inventoryTitle}>SANDIK ENVANTERİ</Text>
          <Text style={styles.inventoryCount}>{inventoryChests.length}/3</Text>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.inventorySlots}>
          {inventorySlots.map((chest, index) => <InventoryChestSlot key={chest?.id ?? `empty-${index}`} chest={chest} index={index}
            onPress={() => chest && openInventoryChest(chest)} />)}
        </ScrollView>
      </View>
      {!summary?.enabled ? <Text style={styles.empty}>TK Jetonu mağazası henüz açılmadı.</Text> : items.length ? <>
      {items.map(item => {
        const affordable = summary.balance >= item.price && summary.seals >= item.requiredSeals;
        return <View key={item.gameId} style={styles.card}>
          {item.photoUrl ? <Image source={{ uri: item.photoUrl }} style={styles.vehiclePhoto} resizeMode="contain" /> : null}
          <Text style={styles.rarity}>{item.collectibleOnly ? 'KOLEKSİYONLUK' : item.rarity === 'unique' ? 'TEKİL' : 'NADİR'} · {item.serialNumber ?? 'KOLEKSİYON'}</Text>
          <Text style={styles.name}>{item.collectibleOnly ? `${item.brand} ${item.model}` : item.specialName || `${item.brand} ${item.model}`}</Text>
          <Text style={styles.model}>{item.collectibleOnly ? 'Numaralı özel seri · Kilometre ve piyasa değeri yok' : `${item.brand} ${item.model} ${item.trim}`}</Text>
          {item.remaining !== undefined ? <Text style={styles.stock}>Kalan {item.remaining} araç</Text> : null}
          <View style={styles.cardBottom}>
            <View style={styles.price}><Image source={coin} style={styles.smallCoin} /><Text style={styles.priceText}>{item.price}</Text></View>
            <Pressable accessibilityLabel={`${item.brand} ${item.model} jetonla satın al`} disabled={!affordable || !!busy}
              onPress={() => confirm(item.gameId, item.offerId, `${item.brand} ${item.model}`, item.price)} style={[styles.button, !affordable && styles.disabled]}>
              <Text style={styles.buttonText}>{summary.seals < item.requiredSeals ? `${item.requiredSeals} MÜHÜR GEREKLİ` : affordable ? 'SATIN AL' : 'JETON YETERSİZ'}</Text>
            </Pressable>
          </View>
        </View>;
      })}
      {offers.status === 'CanLoadMore' ? <Pressable style={styles.moreButton} onPress={() => offers.loadMore(20)}><Text style={styles.moreText}>Daha fazla seri göster</Text></Pressable> : null}
      {vehicles.status === 'CanLoadMore' ? <Pressable style={styles.moreButton} onPress={() => vehicles.loadMore(20)}><Text style={styles.moreText}>Daha fazla araç göster</Text></Pressable> : null}
      </> : !chests?.length ? <Text style={styles.empty}>Henüz jetonluk koleksiyon aracı yok.</Text> : null}
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F2EFE7' }, content: { padding: 18, paddingBottom: 42, gap: 12 },
  hero: { backgroundColor: '#102B26', borderRadius: 12, padding: 16, flexDirection: 'row', alignItems: 'center', gap: 14 },
  heroCoin: { width: 66, height: 66 }, label: { color: '#CFA348', fontSize: 10, fontWeight: '900', letterSpacing: 2 },
  balance: { color: '#FFF5D7', fontSize: 28, fontWeight: '900' }, seals: { marginLeft: 'auto', alignItems: 'center' }, sealImage: { width: 41, height: 41 },
  sealCount: { color: '#FFF5D7', fontSize: 19, fontWeight: '900' }, sealLabel: { color: '#CFA348', fontSize: 8, fontWeight: '900' },
  card: { padding: 16, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D8D0BB' },
  inventorySection: { gap: 10, marginTop: 5, marginBottom: 8 },
  inventoryHeadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inventoryTitle: { color: '#173A32', fontSize: 13, fontWeight: '900', letterSpacing: 1.3 },
  inventoryCount: { color: '#7A765F', fontSize: 11, fontWeight: '800' },
  inventorySlots: { gap: 10, paddingRight: 18, paddingVertical: 2 },
  inventorySlot: { width: 116, height: 143, borderRadius: 12, borderWidth: 1, borderStyle: 'dashed', borderColor: '#D4CAB5',
    backgroundColor: '#EAE5D9', alignItems: 'center', justifyContent: 'center' },
  filledSlot: { borderStyle: 'solid', borderColor: '#BDA774', backgroundColor: '#FFF9EC' },
  slotName: { color: '#173A32', fontSize: 11, fontWeight: '900', letterSpacing: 0.9, marginTop: -2 },
  slotLevel: { color: '#98702A', fontSize: 10, fontWeight: '800', marginTop: 4 },
  emptySlotShape: { width: 70, height: 70, borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: '#CFC5B1',
    alignItems: 'center', justifyContent: 'center', backgroundColor: '#E3DCCF' },
  vehiclePhoto: { width: '100%', height: 140, backgroundColor: '#F3F1EB', marginBottom: 12 },
  rarity: { color: '#A97B1E', fontSize: 10, fontWeight: '900' }, name: { color: '#173A32', fontSize: 18, fontWeight: '900', marginTop: 5 },
  model: { color: '#64746D', fontSize: 12, marginTop: 3 }, cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16 },
  stock: { color: '#65716B', fontSize: 11, marginTop: 5 },
  price: { flexDirection: 'row', alignItems: 'center', gap: 4 }, smallCoin: { width: 29, height: 29 }, priceText: { color: '#9C6811', fontSize: 17, fontWeight: '900' },
  button: { backgroundColor: '#15705C', paddingHorizontal: 13, paddingVertical: 11, borderRadius: 5 }, disabled: { backgroundColor: '#9BA7A1' },
  buttonText: { color: 'white', fontSize: 10, fontWeight: '900' }, empty: { padding: 24, color: '#65716B', textAlign: 'center' },
  moreButton: { borderWidth: 1, borderColor: '#A97B1E', borderRadius: 6, paddingVertical: 12, alignItems: 'center' },
  moreText: { color: '#7A5414', fontSize: 11, fontWeight: '900' },
  chestSection: { gap: 8, marginTop: 8, marginBottom: 6 }, chestHeading: { color: '#173A32', fontWeight: '900', fontSize: 13, letterSpacing: 1.5 },
  chestCard: { minHeight: 92, borderRadius: 12, backgroundColor: '#423427', borderWidth: 1, borderColor: '#B9965F',
    padding: 12, flexDirection: 'row', alignItems: 'center', gap: 11 },
  chestGarage: { backgroundColor: '#2B3542', borderColor: '#8193A1' },
  chestPrestige: { backgroundColor: '#072D29', borderColor: '#CAA04A' },
  chestIcon: { width: 58, height: 58, borderWidth: 1, borderColor: '#CEAD70', borderRadius: 10, justifyContent: 'center', alignItems: 'center', backgroundColor: '#ffffff12' },
  chestCopy: { flex: 1 }, chestName: { color: '#FFF5DC', fontSize: 17, fontWeight: '900' },
  chestPrice: { alignItems: 'flex-end', gap: 4 }, chestPriceAmount: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  chestCoin: { width: 22, height: 22 }, chestPriceText: { color: '#F5CF7A', fontSize: 16, fontWeight: '900' },
  chestAdText: { color: '#F5CF7A', fontSize: 11, fontWeight: '900', letterSpacing: 0.4 },
});
