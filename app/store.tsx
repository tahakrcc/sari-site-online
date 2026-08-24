import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { type Purchase, useIAP } from 'expo-iap';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useStoreHistory, useStorePurchaseContext, useVerifyStorePurchase } from '@/hooks/api';
import { STORE_PRODUCTS } from '@/shared/storeProducts';
import { creditedPurchaseMessage, googleFinalizationPendingMessage } from '@/shared/storePurchaseMessaging';

type PurchaseProcessor = (purchase: Purchase) => Promise<void>;
type StorePack = (typeof STORE_PRODUCTS)[number];

export default function StoreScreen() {
  if (process.env.EXPO_OS === 'web') return <StorePreview />;
  return <NativeStore />;
}

function StorePreview() {
  const router = useRouter();

  return (
    <View style={styles.screen}>
      <MarketHeader title="Oyun Parası" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <StoreHero />
        {STORE_PRODUCTS.map((pack) => (
          <StorePackCard
            key={pack.productId}
            pack={pack}
            displayPrice={`${pack.fallbackPriceTry.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`}
          />
        ))}
      </ScrollView>
    </View>
  );
}

function NativeStore() {
  const router = useRouter();
  const getPurchaseContext = useStorePurchaseContext();
  const verifyPurchase = useVerifyStorePurchase();
  const history = useStoreHistory();
  const processorRef = useRef<PurchaseProcessor | null>(null);
  const finishRef = useRef<((args: { purchase: Purchase; isConsumable?: boolean }) => Promise<void>) | null>(null);
  const queueRef = useRef(Promise.resolve());
  const processingRef = useRef(new Set<string>());
  const [accountToken, setAccountToken] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const enqueue = (purchase: Purchase) => {
    const key = `${purchase.productId}:${purchase.transactionId ?? purchase.id ?? purchase.purchaseToken ?? ''}`;
    if (processingRef.current.has(key)) return;
    processingRef.current.add(key);
    queueRef.current = queueRef.current.then(async () => {
      try { await processorRef.current?.(purchase); }
      finally { processingRef.current.delete(key); }
    });
  };

  const { connected, products, availablePurchases, fetchProducts, getAvailablePurchases, requestPurchase, finishTransaction } = useIAP({
    onPurchaseSuccess: enqueue,
    onPurchaseError: (error) => {
      setBusyProductId(null);
      if (error.code !== 'user-cancelled') setMessage(error.message || 'Satın alma tamamlanamadı.');
    },
    onError: (error) => setMessage(error.message),
  });
  finishRef.current = finishTransaction;

  useEffect(() => {
    let active = true;
    getPurchaseContext({})
      .then(({ accountToken: token }) => { if (active) setAccountToken(token); })
      .catch(() => { if (active) setMessage('Mağaza hesabı hazırlanamadı.'); });
    return () => { active = false; };
  }, [getPurchaseContext]);

  useEffect(() => {
    if (!connected) return;
    void fetchProducts({ skus: STORE_PRODUCTS.map((product) => product.productId), type: 'in-app' });
    void getAvailablePurchases().catch(() => setMessage('Tamamlanmamış satın almalar şu an alınamadı; tekrar satın almayın, bağlantı gelince yeniden denenecek.'));
  }, [connected, fetchProducts, getAvailablePurchases]);

  useEffect(() => {
    for (const purchase of availablePurchases) enqueue(purchase);
  // enqueue uses refs intentionally; available purchases are replayed serially.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availablePurchases]);

  useEffect(() => {
    processorRef.current = async (purchase) => {
      if (purchase.purchaseState !== 'purchased') {
        setBusyProductId(null);
        setMessage('Ödeme beklemede. Mağaza onayladığında bakiye otomatik eklenecek.');
        return;
      }
      const purchaseToken = purchase.purchaseToken;
      if (!purchaseToken) {
        setBusyProductId(null);
        setMessage('Mağaza doğrulama anahtarı alınamadı. İşlemi tekrar satın almayın; destekle iletişime geçin.');
        return;
      }
      let result: Awaited<ReturnType<typeof verifyPurchase>>;
      try {
        result = await verifyPurchase({
          platform: Platform.OS === 'ios' ? 'ios' : 'android',
          productId: purchase.productId,
          transactionId: purchase.transactionId ?? purchase.id,
          purchaseToken,
        });
      } catch (error) {
        setMessage(error instanceof Error ? `${error.message} Tekrar satın almayın; işlem bağlantı gelince yeniden denenecek.` : 'Satın alma sunucuda doğrulanamadı. Tekrar satın almayın; işlem yeniden denenecek.');
        setBusyProductId(null);
        return;
      }
      const formattedCoins = formatPrice(result.coins);
      if (Platform.OS === 'android' && !result.serverFinalized) {
        setMessage(googleFinalizationPendingMessage(formattedCoins));
        setBusyProductId(null);
        return;
      }
      setMessage(creditedPurchaseMessage(formattedCoins, result.bonusPromotionCount));
      try {
        await finishRef.current?.({ purchase, isConsumable: true });
      } catch {
        setMessage(creditedPurchaseMessage(formattedCoins, result.bonusPromotionCount, true));
      } finally {
        setBusyProductId(null);
      }
    };
    return () => { processorRef.current = null; };
  }, [verifyPurchase]);

  const buy = (productId: string) => {
    if (!connected || !accountToken || busyProductId) return;
    setMessage(null);
    setBusyProductId(productId);
    void requestPurchase({
      type: 'in-app',
      request: {
        apple: { sku: productId, appAccountToken: accountToken },
        google: { skus: [productId], obfuscatedAccountId: accountToken },
      },
    }).catch((error: unknown) => {
      setBusyProductId(null);
      setMessage(error instanceof Error ? error.message : 'Mağaza açılamadı.');
    });
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Oyun Parası" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <StoreHero />
        {STORE_PRODUCTS.map((pack) => {
          const storeProduct = products.find((product) => product.id === pack.productId);
          const displayPrice = storeProduct?.displayPrice ?? `${pack.fallbackPriceTry.toLocaleString('tr-TR', { minimumFractionDigits: 2 })} TL`;
          const busy = busyProductId === pack.productId;
          return (
            <StorePackCard
              key={pack.productId}
              pack={pack}
              displayPrice={displayPrice}
              busy={busy}
              disabled={!connected || !accountToken || Boolean(busyProductId)}
              onPress={() => buy(pack.productId)}
            />
          );
        })}
        {!connected ? <Text style={styles.info}>App Store / Google Play bağlantısı bekleniyor…</Text> : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        {history.length ? (
          <View style={styles.history}>
            <Text style={styles.historyTitle}>Son satın almalar</Text>
            {history.slice(0, 5).map((item) => (
              <View key={item.id} style={styles.historyRow}>
                <Text style={styles.historyCoins}>{item.status === 'refunded' ? '−' : '+'}{formatPrice(item.coins)}</Text>
                <Text style={styles.historyStatus}>{item.status === 'refunded' ? 'İade edildi' : 'Tamamlandı'}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

function StoreHero() {
  return (
    <View style={styles.hero}>
      <AppIcon name="cart" size={30} color={colors.primary} />
      <Text style={styles.heroTitle}>Tek bakiye, doğrudan oyun içinde</Text>
      <Text style={styles.heroText}>Satın aldığın oyun parası normal bakiyene eklenir, süresi dolmaz ve gerçek paraya çevrilemez.</Text>
    </View>
  );
}

function StorePackCard({
  pack,
  displayPrice,
  busy = false,
  disabled = false,
  onPress,
}: {
  pack: StorePack;
  displayPrice: string;
  busy?: boolean;
  disabled?: boolean;
  onPress?: () => void;
}) {
  const priceContent = busy ? (
    <ActivityIndicator color={colors.ink} />
  ) : (
    <View style={styles.priceCopy}>
      <Text style={styles.buyText}>{displayPrice}</Text>
    </View>
  );

  return (
    <View style={[styles.pack, pack.popular && styles.packPopular]}>
      {pack.popular ? <Text style={styles.popular}>EN POPÜLER</Text> : null}
      <View style={styles.packCopy}>
        <Text style={styles.packCoins}>{formatPrice(pack.coins)}</Text>
        <Text style={styles.packLabel}>{pack.label} · oyun parası</Text>
        {pack.bonusPromotionCount ? <Text style={styles.packBonus}>+ {pack.bonusPromotionCount} × 3 saat öne çıkarma</Text> : null}
      </View>
      {onPress ? (
        <Pressable disabled={disabled} onPress={onPress} style={[styles.buyButton, disabled && styles.disabled]}>
          {priceContent}
        </Pressable>
      ) : (
        <View style={styles.buyButton}>{priceContent}</View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  hero: { padding: spacing.xl, borderRadius: radius.lg, backgroundColor: colors.ink },
  heroTitle: { marginTop: spacing.md, color: colors.surface, fontSize: 18, fontWeight: '900' },
  heroText: { marginTop: spacing.sm, color: '#CBD4DA', fontSize: 11, lineHeight: 17 },
  pack: { flexDirection: 'row', alignItems: 'center', padding: spacing.lg, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface },
  packPopular: { borderWidth: 2, borderColor: colors.primaryDark, backgroundColor: '#FFFDF4' },
  popular: { position: 'absolute', top: -9, left: spacing.md, paddingHorizontal: 8, paddingVertical: 2, color: colors.ink, backgroundColor: colors.primary, fontSize: 8, fontWeight: '900' },
  packCopy: { flex: 1 },
  packCoins: { color: colors.ink, fontSize: 18, fontWeight: '900' },
  packLabel: { marginTop: 2, color: colors.muted, fontSize: 10, fontWeight: '700' },
  packBonus: { marginTop: 6, color: colors.success, fontSize: 9, fontWeight: '800' },
  buyButton: { minWidth: 88, minHeight: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, borderRadius: radius.sm, backgroundColor: colors.primary },
  priceCopy: { alignItems: 'center' },
  buyText: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  disabled: { opacity: 0.5 },
  info: { color: colors.muted, fontSize: 10, textAlign: 'center' },
  message: { padding: spacing.md, color: colors.ink, fontSize: 11, lineHeight: 16, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' },
  history: { padding: spacing.lg, backgroundColor: colors.surface },
  historyTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  historyRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: colors.border },
  historyCoins: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  historyStatus: { color: colors.muted, fontSize: 10 },
});
