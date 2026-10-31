import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { useSafeRouter } from '@/lib/navigation';
import { getPendingTransactionsIOS, type Purchase, useIAP } from 'expo-iap';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useStoreHistory, useStorePurchaseContext, useVerifyStorePurchase } from '@/hooks/api';
import { STORE_PRODUCTS } from '@/shared/storeProducts';
import { creditedPurchaseMessage, googleFinalizationPendingMessage, purchaseVerificationFailedMessage } from '@/shared/storePurchaseMessaging';
import { errorMessage } from '@/lib/errors';

type PurchaseProcessor = (purchase: Purchase) => Promise<void>;
type StorePack = (typeof STORE_PRODUCTS)[number];
const PURCHASE_SHEET_TIMEOUT_MS = 30_000;

export default function StoreScreen() {
  if (process.env.EXPO_OS === 'web') return <StorePreview />;
  return <NativeStore />;
}

function StorePreview() {
  const router = useSafeRouter();

  return (
    <ScreenSafeArea style={styles.screen}>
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
    </ScreenSafeArea>
  );
}

function NativeStore() {
  const router = useSafeRouter();
  const getPurchaseContext = useStorePurchaseContext();
  const verifyPurchase = useVerifyStorePurchase();
  const history = useStoreHistory();
  const processorRef = useRef<PurchaseProcessor | null>(null);
  const finishRef = useRef<((args: { purchase: Purchase; isConsumable?: boolean }) => Promise<void>) | null>(null);
  const queueRef = useRef(Promise.resolve());
  const processingRef = useRef(new Set<string>());
  const unfinishedRef = useRef(new Map<string, Purchase>());
  const recoveryRef = useRef<() => Promise<void>>(async () => {});
  const recoveringRef = useRef(false);
  const activeProductRef = useRef<string | null>(null);
  const purchaseSheetTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const [accountToken, setAccountToken] = useState<string | null>(null);
  const [busyProductId, setBusyProductId] = useState<string | null>(null);
  const [catalogStatus, setCatalogStatus] = useState<'waiting' | 'loading' | 'ready' | 'error'>('waiting');
  const [message, setMessage] = useState<string | null>(null);
  const [recovering, setRecovering] = useState(false);

  const finishBusyState = (productId?: string) => {
    if (productId && activeProductRef.current !== productId) return false;
    clearTimeout(purchaseSheetTimerRef.current);
    activeProductRef.current = null;
    setBusyProductId(null);
    return true;
  };

  const enqueue = (purchase: Purchase) => {
    const key = `${purchase.productId}:${purchase.transactionId ?? purchase.id ?? purchase.purchaseToken ?? ''}`;
    unfinishedRef.current.set(key, purchase);
    if (processingRef.current.has(key)) return;
    processingRef.current.add(key);
    queueRef.current = queueRef.current.then(async () => {
      try { await processorRef.current?.(purchase); }
      finally { processingRef.current.delete(key); }
    }).catch(() => {
      if (!activeProductRef.current || finishBusyState(purchase.productId)) {
        setMessage('İşlem tamamlanamadı. Tekrar satın almadan aşağıdaki düğmeyle kontrol edebilirsin.');
      }
    });
  };

  const { connected, products, availablePurchases, fetchProducts, getAvailablePurchases, requestPurchase, finishTransaction } = useIAP({
    onPurchaseSuccess: enqueue,
    onPurchaseError: (error) => {
      const belongsToActivePurchase = !error.productId || !activeProductRef.current || error.productId === activeProductRef.current;
      if (belongsToActivePurchase) finishBusyState();
      if (belongsToActivePurchase && error.code !== 'user-cancelled') setMessage(errorMessage(error, 'Satın alma tamamlanamadı. Lütfen tekrar dene.'));
    },
    onError: (error) => setMessage(errorMessage(error, 'Mağazaya bağlanılamadı. Lütfen tekrar dene.')),
  });
  finishRef.current = finishTransaction;

  useEffect(() => {
    let active = true;
    getPurchaseContext({})
      .then(({ accountToken: token }) => { if (active) setAccountToken(token); })
      .catch(() => { if (active) setMessage('Mağaza hesabı hazırlanamadı.'); });
    return () => { active = false; clearTimeout(purchaseSheetTimerRef.current); };
  }, [getPurchaseContext]);

  useEffect(() => {
    for (const purchase of availablePurchases) enqueue(purchase);
  // enqueue uses refs intentionally; available purchases are replayed serially.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availablePurchases]);

  useEffect(() => {
    processorRef.current = async (purchase) => {
      const belongsToActivePurchase = activeProductRef.current === purchase.productId;
      if (purchase.purchaseState !== 'purchased') {
        if (!activeProductRef.current || belongsToActivePurchase) {
          finishBusyState(purchase.productId);
          setMessage('Ödeme beklemede. Mağaza onayladığında bakiye otomatik eklenecek.');
        }
        return;
      }
      const purchaseToken = purchase.purchaseToken;
      if (!purchaseToken) {
        if (!activeProductRef.current || belongsToActivePurchase) {
          finishBusyState(purchase.productId);
          setMessage('Mağaza doğrulama anahtarı alınamadı. İşlemi tekrar satın almayın; destekle iletişime geçin.');
        }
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
        const errorMessage = error instanceof Error ? error.message : '';
        const belongsToAnotherPlayer = errorMessage.includes('bu oyuncu hesabına ait değil');
        if (!activeProductRef.current || belongsToActivePurchase) {
          finishBusyState(purchase.productId);
          setMessage(belongsToAnotherPlayer
            ? 'Bu cihazda başka bir oyun hesabından kalan tamamlanmamış bir test işlemi var. Yeni ödeme alınmadı; mağazayı tekrar açmadan önce test satın alma geçmişini temizle.'
            : purchaseVerificationFailedMessage());
        }
        return;
      }
      if (result.outcome === 'refunded') {
        try {
          // Android refunded items are no longer consumable. StoreKit may still
          // replay an unfinished transaction; clear it without reporting credit.
          if (Platform.OS === 'ios') {
            if (!finishRef.current) throw new Error('Store disconnected');
            await finishRef.current({ purchase, isConsumable: true });
          }
          const key = `${purchase.productId}:${purchase.transactionId ?? purchase.id ?? purchase.purchaseToken ?? ''}`;
          unfinishedRef.current.delete(key);
        } catch { /* Keep the item for a later cleanup attempt. */ }
        if (!activeProductRef.current || belongsToActivePurchase) {
          finishBusyState(purchase.productId);
          setMessage('Bu satın alma iade edilmiş. Oyun parası veya öne çıkarma hakkı eklenmedi.');
        }
        return;
      }
      if (result.outcome === 'stale_sandbox_transaction') {
        try {
          if (!finishRef.current) throw new Error('Store disconnected');
          await finishRef.current({ purchase, isConsumable: true });
          const key = `${purchase.productId}:${purchase.transactionId ?? purchase.id ?? purchase.purchaseToken ?? ''}`;
          unfinishedRef.current.delete(key);
          if (!activeProductRef.current || belongsToActivePurchase) {
            finishBusyState(purchase.productId);
            setMessage('Eski TestFlight işlemi temizlendi. Pakete yeniden basabilirsin.');
          }
        } catch {
          if (!activeProductRef.current || belongsToActivePurchase) {
            finishBusyState(purchase.productId);
            setMessage('Eski TestFlight işlemi temizlenemedi. Uygulamayı kapatıp tekrar aç ve yeniden kontrol et.');
          }
        }
        return;
      }
      if (result.outcome === 'account_mismatch_pending') {
        if (!activeProductRef.current || belongsToActivePurchase) {
          finishBusyState(purchase.productId);
          setMessage('Bu ödeme başka bir oyun hesabında henüz tamamlanmamış. İşlem korunuyor; tüketilmedi ve yeniden ödeme alınmadı. Satın aldığın hesapla giriş yapıp “Satın Alımları Kontrol Et” düğmesine bas.');
        }
        return;
      }
      const formattedCoins = formatPrice(result.coins);
      if (Platform.OS === 'android' && !result.serverFinalized) {
        setMessage(googleFinalizationPendingMessage(formattedCoins));
        finishBusyState(purchase.productId);
        return;
      }
      setMessage(creditedPurchaseMessage(formattedCoins, result.bonusPromotionCount));
      try {
        if (!finishRef.current) throw new Error('Store disconnected');
        await finishRef.current({ purchase, isConsumable: true });
        const key = `${purchase.productId}:${purchase.transactionId ?? purchase.id ?? purchase.purchaseToken ?? ''}`;
        unfinishedRef.current.delete(key);
      } catch {
        setMessage(creditedPurchaseMessage(formattedCoins, result.bonusPromotionCount, true));
      } finally {
        finishBusyState(purchase.productId);
      }
    };
    return () => { processorRef.current = null; };
  }, [verifyPurchase]);

  recoveryRef.current = async () => {
    if (!connected || recoveringRef.current || AppState.currentState !== 'active') return;
    recoveringRef.current = true;
    setRecovering(true);
    setCatalogStatus('loading');
    try {
      if (!accountToken) {
        const context = await getPurchaseContext({});
        setAccountToken(context.accountToken);
      }
      // Consumable iOS transactions can be unfinished without being current entitlements.
      if (Platform.OS === 'ios') {
        for (const purchase of await getPendingTransactionsIOS()) enqueue(purchase);
      }
      await getAvailablePurchases();
      for (const purchase of unfinishedRef.current.values()) enqueue(purchase);
      await queueRef.current;
      await fetchProducts({ skus: STORE_PRODUCTS.map((product) => product.productId), type: 'in-app' });
      setCatalogStatus('ready');
    } catch {
      setCatalogStatus('error');
      setMessage('Mağazaya ulaşılamadı. Tekrar satın alma; bağlantın geldiğinde yeniden kontrol edebilirsin.');
    } finally {
      recoveringRef.current = false;
      setRecovering(false);
    }
  };

  useEffect(() => {
    if (!connected) return;
    void recoveryRef.current();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void recoveryRef.current();
    });
    let wasOnline: boolean | undefined;
    const unsubscribe = NetInfo.addEventListener((state) => {
      const online = state.isConnected === true && state.isInternetReachable !== false;
      if (online && wasOnline === false) void recoveryRef.current();
      wasOnline = online;
    });
    return () => { subscription.remove(); unsubscribe(); };
  }, [connected]);

  const buy = (productId: string) => {
    if (!connected || !accountToken || busyProductId) return;
    if (!products.some((product) => product.id === productId)) {
      setMessage('Bu paket şu anda App Store / Google Play kataloğunda kullanılamıyor.');
      return;
    }
    setMessage(null);
    activeProductRef.current = productId;
    setBusyProductId(productId);
    clearTimeout(purchaseSheetTimerRef.current);
    purchaseSheetTimerRef.current = setTimeout(() => {
      if (activeProductRef.current !== productId) return;
      finishBusyState(productId);
      setMessage('Ödeme ekranı açılamadı veya mağazadan yanıt gelmedi. Yeni ödeme alınmadı; tekrar deneyebilirsin.');
    }, PURCHASE_SHEET_TIMEOUT_MS);
    void requestPurchase({
      type: 'in-app',
      request: {
        apple: { sku: productId, appAccountToken: accountToken },
        google: { skus: [productId], obfuscatedAccountId: accountToken },
      },
    }).catch((error: unknown) => {
      finishBusyState(productId);
      setMessage(errorMessage(error, 'Mağaza açılamadı. Lütfen tekrar dene.'));
    });
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Oyun Parası" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        <StoreHero />
        {STORE_PRODUCTS.map((pack) => {
          const storeProduct = products.find((product) => product.id === pack.productId);
          const displayPrice = storeProduct?.displayPrice ?? (catalogStatus === 'waiting' || catalogStatus === 'loading' ? 'Yükleniyor…' : 'Kullanılamıyor');
          const busy = busyProductId === pack.productId;
          return (
            <StorePackCard
              key={pack.productId}
              pack={pack}
              displayPrice={displayPrice}
              busy={busy}
              disabled={!connected || !accountToken || !storeProduct || Boolean(busyProductId)}
              onPress={() => buy(pack.productId)}
            />
          );
        })}
        {!connected ? <Text style={styles.info}>App Store / Google Play bağlantısı bekleniyor…</Text> : null}
        {catalogStatus === 'ready' && products.length !== STORE_PRODUCTS.length ? (
          <Text style={styles.info}>Bazı paketler mağaza kataloğunda bulunamadı; kullanılamayan paketlerden ödeme başlatılamaz.</Text>
        ) : null}
        {message ? <Text style={styles.message}>{message}</Text> : null}
        <Pressable accessibilityRole="button" disabled={!connected || recovering || Boolean(busyProductId)} onPress={() => void recoveryRef.current()} style={styles.buyButton}>
          <Text style={styles.buyText}>{recovering ? 'Kontrol ediliyor…' : 'Mağazayı ve bekleyen ödemeleri kontrol et'}</Text>
        </Pressable>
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
    </ScreenSafeArea>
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
