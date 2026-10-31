import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import * as Haptics from 'expo-haptics';
import { useLocalSearchParams } from 'expo-router';
import type { Href } from 'expo-router';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useSafeRouter } from '@/lib/navigation';
import { errorMessage } from '@/lib/errors';
import { BrandIdentityMark } from '@/components/ui/BrandIdentityMark';
import { CHEST_DEFAULTS, CHEST_TIERS, type ChestTier } from '@/shared/tkChests';
import { ChestImage } from '@/components/tk/ChestArtwork';
import { ChestRewardVehicle } from '@/components/tk/ChestRewardVehicle';
import { ChestBurstEffect } from '@/components/tk/ChestBurstEffect';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { SealExchangeModal } from '@/components/tk/SealExchangeModal';
import { RewardedPromotionButton } from '@/components/ads/RewardedPromotionButton';
import type { Id } from '@/convex/_generated/dataModel';

const PENDING_KEY = 'tk-chest-pending-v2';
const BUY_PENDING_KEY = 'tk-chest-buy-pending-v1';
const tokenIcon = require('@/assets/images/currencies/tk-token.png');
type Receipt = Awaited<ReturnType<ReturnType<typeof useMutation<typeof api.tkChests.open>>>>;
type Pending = { tier: ChestTier; requestId: string; expectedVersion: number; expectedPrice: number;
  inventoryId?: Id<'battlePassChestInventory'> };

export default function TkChestScreen() {
  const router = useSafeRouter();
  const params = useLocalSearchParams<{ tier?: string; inventoryId?: string; autoOpen?: string }>();
  const tier = CHEST_TIERS.find(item => item === params.tier);
  const inventoryId = typeof params.inventoryId === 'string' ? params.inventoryId as Id<'battlePassChestInventory'> : undefined;
  const autoOpen = params.autoOpen === '1' && !!inventoryId;
  const gift = useQuery(api.battlePass.chestDetail, inventoryId ? { inventoryId } : 'skip');
  const inventory = useQuery(api.battlePass.chestInventory, {});
  const [recovery, setRecovery] = useState<Pending | null>(null);
  const [recoveryLoaded, setRecoveryLoaded] = useState(false);
  const chests = useQuery(api.tkChests.catalog, {});
  const summary = useQuery(api.tkShop.summary, {});
  const [adDayKey, setAdDayKey] = useState(() => new Date().toISOString().slice(0, 10));
  const dailyAd = useQuery(api.tkChests.dailyAdStatus, tier === 'city' && !inventoryId ? { refreshDay: adDayKey } : 'skip');
  const pendingKey = summary?.playerId ? `${PENDING_KEY}:${summary.playerId}` : null;
  const serverPending = useQuery(api.tkChests.pending, {});
  const savedReceipt = useQuery(api.tkChests.receiptByRequest, recovery ? { requestId: recovery.requestId } : 'skip');
  const openChest = useMutation(api.tkChests.open);
  const buyToInventory = useMutation(api.tkChests.buyToInventory);
  const completeChest = useMutation(api.tkChests.complete);
  const chest = chests?.find(item => item.tier === tier);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [stage, setStage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [delivering, setDelivering] = useState(false);
  const [deliveryError, setDeliveryError] = useState<string | null>(null);
  const [deliveredRequest, setDeliveredRequest] = useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sealExchangeVisible, setSealExchangeVisible] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [modelReady, setModelReady] = useState(false);
  const [modelFailed, setModelFailed] = useState(false);
  const [modelAttempt, setModelAttempt] = useState(0);
  const [poolInfoOpen, setPoolInfoOpen] = useState(false);
  const stageMotion = useRef(new Animated.Value(0)).current;
  const logoRise = useRef(new Animated.Value(0)).current;
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const playedRequest = useRef<string | null>(null);
  const autoOpenStarted = useRef(false);
  const missingInventoryShown = useRef(false);
  const purchaseLock = useRef(false);
  const deliveryLock = useRef<string | null>(null);
  const entries = (gift?.entries ?? chest?.entries ?? []).slice().sort((a, b) => b.weight - a.weight);
  const brands = [...new Set(entries.map(entry => entry.brand))].sort((a, b) => a.localeCompare(b, 'tr'));
  useEffect(() => {
    const timer = setInterval(() => setAdDayKey(new Date().toISOString().slice(0, 10)), 60_000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then(enabled => { if (alive) setReduceMotion(enabled); }).catch(() => {});
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (stage < 1) return;
    stageMotion.setValue(0);
    Animated.timing(stageMotion, { toValue: 1, duration: reduceMotion ? 0 : 820,
      easing: Easing.out(Easing.sin), useNativeDriver: true }).start();
    if (!reduceMotion && stage === 2) void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    if (!reduceMotion && stage === 3) void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
  }, [stage, stageMotion, reduceMotion]);

  useEffect(() => {
    logoRise.stopAnimation();
    logoRise.setValue(0);
    if (stage !== 2) return;
    const motion = Animated.timing(logoRise, {
      toValue: 1,
      duration: reduceMotion ? 0 : 2700,
      delay: reduceMotion ? 0 : 250,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    motion.start();
    return () => motion.stop();
  }, [stage, logoRise, reduceMotion]);

  useEffect(() => {
    if (reduceMotion && receipt && stage > 0 && stage < 3) setStage(3);
  }, [reduceMotion, receipt, stage]);

  useEffect(() => {
    if (!receipt || stage !== 3 || modelReady || modelFailed) return;
    const timeout = setTimeout(() => setModelFailed(true), 20_000);
    return () => clearTimeout(timeout);
  }, [receipt, stage, modelReady, modelFailed, modelAttempt]);

  useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

  useEffect(() => {
    setRecovery(null);
    setRecoveryLoaded(false);
    if (!pendingKey) return;
    let alive = true;
    void AsyncStorage.getItem(pendingKey).then(raw => {
      if (!alive) return;
      if (raw) {
        try {
          const saved = JSON.parse(raw) as Pending;
          if (saved.tier === tier && saved.inventoryId === inventoryId && typeof saved.requestId === 'string'
            && typeof saved.expectedVersion === 'number' && typeof saved.expectedPrice === 'number') setRecovery(saved);
        } catch { void AsyncStorage.removeItem(pendingKey); }
      }
    }).finally(() => { if (alive) setRecoveryLoaded(true); });
    return () => { alive = false; };
  }, [tier, inventoryId, pendingKey]);

  useEffect(() => {
    if (!recovery || savedReceipt?.requestId !== recovery.requestId || receipt) return;
    if (savedReceipt.delivered) {
      if (pendingKey) void AsyncStorage.removeItem(pendingKey).catch(() => {});
      setRecovery(null);
      if (autoOpen) play(savedReceipt);
    } else play(savedReceipt);
    // A saved request is replayed only once when its server receipt arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recovery?.requestId, savedReceipt?.requestId, savedReceipt?.delivered]);

  useEffect(() => {
    if (!serverPending || recovery?.requestId === serverPending.requestId || receipt || serverPending.tier !== tier
      || serverPending.inventoryId !== inventoryId) return;
    setRecovery({ tier: serverPending.tier, requestId: serverPending.requestId,
      expectedVersion: gift?.configVersion ?? chest?.version ?? 0,
      expectedPrice: serverPending.inventoryId ? 0 : chest?.price ?? 0,
      inventoryId: serverPending.inventoryId });
  }, [serverPending, recovery, receipt, tier, inventoryId, gift?.configVersion, chest?.version, chest?.price]);

  const deliver = async (requestId: string) => {
    if (deliveryLock.current === requestId || deliveredRequest === requestId) return;
    deliveryLock.current = requestId;
    setDelivering(true);
    setDeliveryError(null);
    try {
      const completed = await completeChest({ requestId });
      setReceipt(completed);
      setDeliveredRequest(requestId);
      if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
      setRecovery(null);
    } catch (error) {
      setDeliveryError(errorMessage(error, 'Araç garaja eklenemedi. Yeniden dene.'));
    } finally {
      deliveryLock.current = null;
      setDelivering(false);
    }
  };

  useEffect(() => {
    if (!receipt || stage !== 3 || receipt.delivered || deliveredRequest === receipt.requestId) return;
    void deliver(receipt.requestId);
    // Delivery starts only after the reveal (or the explicit skip) reaches its result.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt?.requestId, receipt?.delivered, stage]);

  const play = (result: Receipt) => {
    if (playedRequest.current === result.requestId) return;
    playedRequest.current = result.requestId;
    timers.current.forEach(clearTimeout); timers.current = [];
    setReceipt(result); setModelReady(false); setModelFailed(false); setModelAttempt(0);
    setDeliveredRequest(result.delivered ? result.requestId : null);
    setDeliveryError(null);
    if (autoOpen && !result.delivered) {
      if (reduceMotion) setStage(3);
      else {
        setStage(1);
        timers.current.push(setTimeout(() => setStage(2), 2500));
        timers.current.push(setTimeout(() => setStage(3), 6200));
      }
    } else setStage(result.delivered && autoOpen ? 3 : 0);
  };

  const startReveal = () => {
    if (!receipt || stage !== 0) return;
    timers.current.forEach(clearTimeout); timers.current = [];
    if (reduceMotion) { setStage(3); return; }
    setStage(1);
    timers.current.push(setTimeout(() => setStage(2), 2500));
    timers.current.push(setTimeout(() => setStage(3), 6200));
  };

  const purchase = async (pending: Pending) => {
    if (purchaseLock.current || !pendingKey) return;
    purchaseLock.current = true;
    setBusy(true);
    try {
      await AsyncStorage.setItem(pendingKey, JSON.stringify(pending));
      setRecovery(pending);
      const result = await openChest(pending);
      play(result);
    } catch (error) {
      const fallback = 'Bağlantını kontrol edip yeniden dene.';
      const message = errorMessage(error, fallback);
      // A rejected transaction cannot have spent TK. Keep the request only when
      // the network outcome is uncertain, so retrying cannot buy twice.
      if (message !== fallback && !/Bağlantı kurulamadı|İşlem beklenenden uzun sürdü/u.test(message)) {
        await AsyncStorage.removeItem(pendingKey);
        setRecovery(null);
      }
      if (autoOpen) {
        Alert.alert('Sandık açılamadı', message, [
          { text: 'Envantere dön', onPress: () => router.dismissTo('/tk-shop') },
          ...(message.includes('Garajın dolu') ? [{ text: 'Garaja git', onPress: () => router.push('/inventory') }] : []),
        ]);
      } else if (message.includes('Garajın dolu')) {
        Alert.alert('Garajında yer aç', message, [
          { text: 'Tamam', style: 'cancel' },
          { text: 'Garaja git', onPress: () => router.push('/inventory') },
        ]);
      } else Alert.alert('Sandık açılamadı', message);
    } finally { purchaseLock.current = false; setBusy(false); }
  };

  useEffect(() => {
    if (!autoOpen || !gift || gift.openedAt || !pendingKey || !recoveryLoaded || serverPending === undefined
      || serverPending || autoOpenStarted.current || receipt || recovery) return;
    autoOpenStarted.current = true;
    void purchase({ tier: gift.tier, requestId: Crypto.randomUUID(), expectedVersion: gift.configVersion,
      expectedPrice: 0, inventoryId: gift.id });
    // Confirmed on the inventory shelf; skip the detail and second confirmation screens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen, gift?.id, gift?.openedAt, pendingKey, recoveryLoaded, serverPending, receipt?.requestId, recovery?.requestId]);

  useEffect(() => {
    if (!autoOpen || gift !== null || missingInventoryShown.current) return;
    missingInventoryShown.current = true;
    Alert.alert('Sandık bulunamadı', 'Sandık artık envanterinde değil.', [
      { text: 'Envantere dön', onPress: () => router.dismissTo('/tk-shop') },
    ]);
  }, [autoOpen, gift, router]);

  const confirm = () => {
    if (inventoryId) {
      if (gift && !gift.openedAt) setConfirmOpen(true);
      return;
    }
    if (!chest || !tier || !summary) return;
    if ((inventory?.length ?? 0) >= 3) {
      Alert.alert('Sandık envanteriniz dolu', 'Yeni sandık almak için envanterindeki bir sandığı aç.', [
        { text: 'Tamam', style: 'cancel' },
        { text: 'Envantere git', onPress: () => router.dismissTo('/tk-shop') },
      ]);
      return;
    }
    if (summary.balance < chest.price) {
      setSealExchangeVisible(true);
      return;
    }
    setConfirmOpen(true);
  };

  const confirmPurchase = () => {
    if ((!chest && !gift) || !tier || busy || purchaseLock.current) return;
    setConfirmOpen(false);
    if (gift && inventoryId) {
      void purchase({ tier, requestId: Crypto.randomUUID(), expectedVersion: gift.configVersion,
        expectedPrice: 0, inventoryId });
      return;
    }
    if (!chest) return;
    purchaseLock.current = true;
    setBusy(true);
    const buyKey = summary?.playerId ? `${BUY_PENDING_KEY}:${summary.playerId}:${tier}` : null;
    void (async () => {
      try {
        const saved = buyKey ? await AsyncStorage.getItem(buyKey) : null;
        const requestId = saved && /^[a-zA-Z0-9-]{16,80}$/.test(saved) ? saved : Crypto.randomUUID();
        if (buyKey) await AsyncStorage.setItem(buyKey, requestId);
        await buyToInventory({ tier, requestId, expectedVersion: chest.version, expectedPrice: chest.price });
        if (buyKey) await AsyncStorage.removeItem(buyKey);
        router.dismissTo('/tk-shop');
      } catch (error) {
        const message = errorMessage(error, 'Lütfen tekrar dene.');
        if (buyKey && message !== 'Lütfen tekrar dene.' && !/Bağlantı kurulamadı|İşlem beklenenden uzun sürdü/u.test(message)) {
          await AsyncStorage.removeItem(buyKey).catch(() => {});
        }
        if (message.includes('Sandık envanteriniz dolu')) {
          Alert.alert('Sandık envanteriniz dolu', 'Yeni sandık almak için envanterindeki bir sandığı aç.', [
            { text: 'Tamam', style: 'cancel' },
            { text: 'Envantere git', onPress: () => router.dismissTo('/tk-shop') },
          ]);
        } else Alert.alert('Satın alınamadı', message);
      } finally { purchaseLock.current = false; setBusy(false); }
    })();
  };

  const finish = async () => {
    if (!receipt || (!receipt.delivered && deliveredRequest !== receipt.requestId)) return;
    if (pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
    setRecovery(null);
    router.replace('/inventory');
  };

  const goBack = async () => {
    if (receipt && (receipt.delivered || deliveredRequest === receipt.requestId) && pendingKey) await AsyncStorage.removeItem(pendingKey).catch(() => {});
    router.back();
  };

  const discardPending = () => {
    if (serverPending) {
      Alert.alert('Bekleyen açılış', 'Sandığını açmadan yeni sandık alamazsın. Önce bu açılışı tamamla.', [
        { text: 'Tamam', style: 'cancel' },
        { text: 'Açılışı sürdür', onPress: () => {
          if (savedReceipt) play(savedReceipt);
          else if (recovery) void purchase(recovery);
        } },
      ]);
      return;
    }
    Alert.alert('Bekleyen istek', 'Bu sandık satın alınmamış. İsteği temizleyip yeniden deneyebilirsin.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Yeniden dene', onPress: () => { if (pendingKey) void AsyncStorage.removeItem(pendingKey); setRecovery(null); } },
    ]);
  };

  if (!tier) return <ScreenSafeArea style={styles.screen}><MarketHeader title="Sandık" compact onBack={() => router.back()} /><Text style={styles.empty}>Sandık bulunamadı.</Text></ScreenSafeArea>;
  if (autoOpen && !receipt) return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title={chest?.name ?? CHEST_DEFAULTS[tier].name} compact onBack={() => void goBack()} />
    <View style={styles.autoOpening}><ActivityIndicator color="#B98C38" size="large" />
      <Text style={styles.autoOpeningText}>Sandık hazırlanıyor…</Text></View>
  </ScreenSafeArea>;
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title={chest?.name ?? CHEST_DEFAULTS[tier].name} compact onBack={() => void goBack()} />
    {!receipt ? <Pressable accessibilityRole="button" accessibilityLabel="Sandık envanterimi aç"
      onPress={() => router.dismissTo('/tk-shop' as Href)} style={styles.inventoryShortcut}>
      <Text style={styles.inventoryShortcutText}>SANDIK ENVANTERİ  ·  {inventory?.length ?? 0}/3</Text><Text style={styles.inventoryShortcutArrow}>›</Text>
    </Pressable> : null}
    {!receipt && serverPending && (serverPending.tier !== tier || serverPending.inventoryId !== inventoryId)
      ? <Pressable accessibilityRole="button" onPress={() => router.push(`/tk-chest?tier=${serverPending.tier}${serverPending.inventoryId ? `&inventoryId=${serverPending.inventoryId}` : ''}` as Href)} style={styles.recovery}>
        <Text style={styles.recoveryText}>Yarım kalan sandığın var · Açılışa dön ›</Text>
      </Pressable> : null}
    {receipt ? <ScrollView style={styles.reveal} contentContainerStyle={styles.revealContent} showsVerticalScrollIndicator={false}>
      {stage === 0 ? <View style={styles.readyScene}>
        <View style={styles.readyHeading}>
          <Text style={styles.readyEyebrow}>{(chest?.name ?? CHEST_DEFAULTS[tier].name).toLocaleUpperCase('tr-TR')}  /  01 ARAÇ</Text>
          <Text style={styles.readyTitle}>Açılışa hazır</Text>
          <Text style={styles.readyCopy}>Sandık açıldığında yeni aracının markası ve modeli ortaya çıkacak.</Text>
        </View>
        <View style={styles.readyDisplay}>
          <View style={styles.displayFloor} />
          <ChestImage tier={tier} artworkUrl={chest?.artworkUrl} size={310} />
        </View>
        <View style={styles.readyFooter}>
          <Text style={styles.readyHint}>ÖDÜLÜN HAZIR  ·  AÇILIŞI BAŞLAT</Text>
          <Pressable accessibilityRole="button" onPress={startReveal} style={styles.readyButton}>
            <Text style={styles.readyButtonText}>Sandığı Aç</Text><Text style={styles.readyButtonArrow}>›</Text>
          </Pressable>
        </View>
      </View> : stage < 3 ? <View style={styles.scene}>
        <View style={styles.sceneHeading}>
          <Text style={styles.sceneEyebrow}>YENİ ARAÇ</Text>
          <View style={styles.sceneSteps}><View style={styles.stepOn} /><View style={stage === 2 ? styles.stepOn : styles.stepOff} /><View style={styles.stepOff} /></View>
        </View>
        <View style={styles.revealDisplay}>
          <View style={styles.displayFloor} />
          <Animated.View style={[styles.sceneObject, { opacity: stageMotion, transform: [
            { translateY: stageMotion.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { scale: stageMotion.interpolate({ inputRange: [0, 1], outputRange: [0.91, 1] }) }] }]}>
            <ChestImage tier={tier} artworkUrl={chest?.artworkUrl} opened={stage === 2} size={300} />
          </Animated.View>
          {stage === 2 ? <ChestBurstEffect reducedMotion={reduceMotion} /> : null}
          {stage === 2 ? <Animated.View style={[styles.brandReveal, {
            opacity: logoRise.interpolate({ inputRange: [0, 0.12, 0.4, 1], outputRange: [0, 0.18, 1, 1] }),
            transform: [
              { translateY: logoRise.interpolate({ inputRange: [0, 1], outputRange: [0, -152] }) },
              { scale: logoRise.interpolate({ inputRange: [0, 0.72, 1], outputRange: [0.72, 1.03, 1] }) },
            ],
          }]}>
            <View style={styles.logoPlate}><BrandIdentityMark brand={receipt.brand} model={receipt.model} size={96} /></View>
          </Animated.View> : null}
        </View>
        <View style={styles.revealCopy}>
          {stage === 1 ? <><Text style={styles.revealCaption}>MÜHÜR AÇILIYOR</Text>
            <Text style={styles.revealSubcaption}>Yeni aracın hazırlanıyor</Text></>
            : <Animated.View style={{ alignItems: 'center', gap: 9,
              opacity: logoRise.interpolate({ inputRange: [0, 0.58, 1], outputRange: [0, 0, 1] }) }}>
              <Text style={styles.revealCaption}>{receipt.brand.toLocaleUpperCase('tr-TR')}</Text>
              <Text style={styles.revealSubcaption}>Marka ortaya çıktı · Model birazdan görünecek</Text>
            </Animated.View>}
        </View>
        <Pressable accessibilityRole="button" onPress={() => setStage(3)} style={styles.skip}><Text style={styles.skipText}>Geç</Text></Pressable>
      </View> : <Animated.View style={[styles.result, { opacity: stageMotion,
        transform: [{ translateY: stageMotion.interpolate({ inputRange: [0, 1], outputRange: [12, 0] }) }] }]}>
        <View style={styles.resultHeading}>
          <View style={styles.resultHeadingCopy}>
            <Text style={styles.resultEyebrow}>SANDIK ÖDÜLÜ</Text>
            <Text style={styles.resultName} numberOfLines={2}>{receipt.brand} {receipt.model}</Text>
          </View>
          <View style={styles.resultBrand}><BrandIdentityMark brand={receipt.brand} model={receipt.model} size={49} /></View>
        </View>
        <View style={styles.vehicleStage}>
          {!modelFailed ? <ChestRewardVehicle key={modelAttempt} brand={receipt.brand} model={receipt.model}
            category={receipt.category} model3d={receipt.model3d}
            onReady={() => setModelReady(true)} onError={() => setModelFailed(true)} /> : null}
          {!modelReady && !modelFailed ? <View style={styles.modelLoading} pointerEvents="none">
            <ActivityIndicator color="#33414A" size="large" /><Text style={styles.modelLoadingText}>3D ARAÇ HAZIRLANIYOR</Text>
          </View> : null}
          {modelFailed ? <View style={styles.modelFallback}>
            {receipt.photoUrl ? <Image source={{ uri: receipt.photoUrl }} resizeMode="contain" style={styles.vehiclePhoto} /> : null}
            <Pressable accessibilityRole="button" onPress={() => { setModelFailed(false); setModelReady(false); setModelAttempt(value => value + 1); }}
              style={styles.retryModel}><Text style={styles.retryModelText}>3D GÖRÜNÜMÜ YENİDEN DENE</Text></Pressable>
          </View> : null}
          {modelReady ? <View pointerEvents="none" style={styles.viewerHint}><Text style={styles.viewerHintText}>360°  ·  DÖNDÜR</Text></View> : null}
        </View>
        <View style={styles.resultInfo}>
          <View style={styles.infoItem}><Text style={styles.infoLabel}>MODEL YILI</Text><Text style={styles.infoValue}>{receipt.year}</Text></View>
          <View style={styles.infoItem}><Text style={styles.infoLabel}>KİLOMETRE</Text><Text style={styles.infoValue}>{receipt.mileage.toLocaleString('tr-TR')} km</Text></View>
          <View style={styles.infoItem}><Text style={styles.infoLabel}>PİYASA DEĞERİ</Text><Text style={styles.infoValue}>{receipt.marketValue.toLocaleString('tr-TR')} ₺</Text></View>
        </View>
        <View style={styles.resultBottom}><Text style={styles.resultCaption}>{receipt.delivered || deliveredRequest === receipt.requestId
          ? 'Araç garajına eklendi' : deliveryError ? 'Araç henüz garaja eklenmedi' : 'Araç garaja ekleniyor…'}</Text>
          <View style={styles.tokenInline}><Image source={tokenIcon} style={styles.tokenSmall} /><Text style={styles.resultBalance}>{receipt.balance} kaldı</Text></View></View>
        {deliveryError ? <Text style={styles.deliveryError}>{deliveryError}</Text> : null}
        <Pressable accessibilityRole="button" disabled={delivering || (!deliveryError && !receipt.delivered && deliveredRequest !== receipt.requestId)}
          style={[styles.resultButton, delivering && styles.disabled]} onPress={() => {
            if (deliveryError) void deliver(receipt.requestId);
            else void finish();
          }}><Text style={styles.resultButtonText}>{deliveryError ? 'Tekrar Dene' : delivering ? 'Garaja Ekleniyor…' : 'Garajımda Gör'}</Text><Text style={styles.resultButtonArrow}>›</Text></Pressable>
      </Animated.View>}
    </ScrollView> : <>
    <ScrollView contentContainerStyle={styles.content}>
      <View style={[styles.intro, tier === 'prestige' && styles.prestigeReveal]}>
        <ChestImage tier={tier} artworkUrl={chest?.artworkUrl} size={88} />
        <View style={styles.introCopy}>
          <Text style={styles.introName}>{chest?.name ?? CHEST_DEFAULTS[tier].name}</Text>
          <Text style={styles.introSub}>1 ARAÇ GARANTİLİ</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Çıkabilecek modeller ve olasılıkları"
          onPress={() => setPoolInfoOpen(true)} style={styles.poolInfoButton}>
          <Text style={styles.poolInfoButtonText}>ⓘ</Text>
        </Pressable>
      </View>
      {recovery ? <View style={styles.recovery}>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => void purchase(recovery)}>
          <Text style={styles.recoveryText}>{busy ? 'Kontrol ediliyor…' : 'Yarım kalan sandık açılışını sürdür'}</Text>
        </Pressable>
        {!busy && savedReceipt === null ? <Pressable accessibilityRole="button" onPress={discardPending} style={styles.discard}>
          <Text style={styles.discardText}>Açılışı kontrol et</Text>
        </Pressable> : null}
      </View> : null}
      <View style={[styles.chestShowcase, tier === 'garage' && styles.garageShowcase,
        tier === 'prestige' && styles.prestigeShowcase]}>
        <View pointerEvents="none" style={styles.showcaseRingOuter} />
        <View pointerEvents="none" style={styles.showcaseRingInner} />
        <View pointerEvents="none" style={styles.showcaseFloor} />
        <ChestImage tier={tier} artworkUrl={chest?.artworkUrl} size={290} />
        <Text style={styles.showcaseCaption}>İÇİNDE 1 SÜRPRİZ ARAÇ</Text>
      </View>
      {!chest && !gift ? <Text style={styles.empty}>Bu sandık henüz satışta değil.</Text> : null}
    </ScrollView>
    <View style={[styles.purchaseDock, tier === 'city' && !inventoryId && styles.purchaseDockStack]}>
      <View style={styles.purchasePrice}><Text style={styles.purchasePriceLabel}>{gift ? 'ENVANTER SANDIĞI' : 'SANDIK FİYATI'}</Text>
        {gift ? <Text style={styles.purchasePriceValue}>Ücretsiz</Text> : <View style={styles.tokenInline}><Image source={tokenIcon} style={styles.tokenDock} /><Text style={styles.purchasePriceValue}>{chest?.price ?? '—'}</Text></View>}</View>
      <Pressable accessibilityRole="button" disabled={(inventoryId ? !gift || !!gift.openedAt : !chest) || busy || !!recovery || !!serverPending} style={[styles.primary, styles.purchaseButton, ((inventoryId ? !gift || !!gift.openedAt : !chest) || busy || !!recovery || !!serverPending) && styles.disabled]} onPress={confirm}>
        <Text style={styles.primaryText}>{busy ? 'HAZIRLANIYOR…' : inventoryId && gift?.openedAt ? 'SANDIK AÇILDI' : gift ? 'ENVANTERDEN AÇ  ›' : inventoryId ? 'ENVANTER KONTROL EDİLİYOR' : chest ? 'ENVANTERE SATIN AL  ›' : 'SATIŞTA DEĞİL'}</Text>
      </Pressable>
      {tier === 'city' && !inventoryId && chest ? <RewardedPromotionButton
        purpose="chest" resumeNonce={dailyAd?.pendingNonce}
        disabled={dailyAd === undefined || dailyAd.usedToday || busy || !!recovery || !!serverPending}
        onMessage={(message, success) => {
          if (!message) return;
          Alert.alert(success ? 'Sandık kazanıldı' : 'Reklam', message,
            success ? [{ text: 'Envantere git', onPress: () => router.dismissTo('/tk-shop') }] : undefined);
        }} style={[styles.adButton, (dailyAd === undefined || dailyAd.usedToday || busy || !!recovery || !!serverPending) && styles.disabled]}>
        {(adBusy, label) => <Text style={styles.adButtonText}>{adBusy ? label : dailyAd?.usedToday
          ? 'BUGÜNKÜ REKLAM HAKKI KULLANILDI' : 'REKLAM İZLE · GÜNDE 1 ÜCRETSİZ SANDIK'}</Text>}
      </RewardedPromotionButton> : null}
    </View>
    </>}
    <Modal visible={poolInfoOpen} transparent animationType="fade" onRequestClose={() => setPoolInfoOpen(false)}>
      <SafeAreaView style={styles.infoBackdrop}>
        <View accessibilityViewIsModal style={styles.infoCard}>
          <View style={styles.infoHeader}>
            <View style={styles.infoModalHeader}>
              <Text style={styles.infoEyebrow}>SANDIK OLASILIKLARI</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Olasılık penceresini kapat"
              onPress={() => setPoolInfoOpen(false)} style={styles.infoCloseButton}>
              <Text style={styles.infoCloseText}>×</Text>
            </Pressable>
            </View>
            <Text style={styles.infoTitle}>{chest?.name ?? CHEST_DEFAULTS[tier].name}</Text>
            <Text style={styles.infoDescription}>Çıkabilecek araçlar ve her açılıştaki şansları</Text>
          </View>
          <ScrollView style={styles.infoList} contentContainerStyle={styles.infoListContent} showsVerticalScrollIndicator>
            {brands.map(brand => <View key={brand} style={styles.infoBrandGroup}>
              <Text style={styles.infoBrandTitle}>{brand}</Text>
              {entries.filter(entry => entry.brand === brand).sort((a, b) => a.model.localeCompare(b.model, 'tr'))
                .map(entry => <View key={entry.catalogId} style={styles.infoModelRow}>
                  <Text style={styles.infoModelName}>{entry.model}</Text>
                  <Text style={styles.infoChance}>%{(entry.weight / 100).toLocaleString('tr-TR', { maximumFractionDigits: 2 })}</Text>
                </View>)}
            </View>)}
            <Text style={styles.infoNote}>{gift ? 'Bu sandığın olasılıkları kazanıldığı anda kaydedildi.' : 'Aynı model başka bir açılışta tekrar çıkabilir.'}</Text>
          </ScrollView>
        </View>
      </SafeAreaView>
    </Modal>
    <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
      <ModalScrollArea style={styles.confirmBackdrop}>
        <View accessibilityViewIsModal style={styles.confirmCard}>
          <Text style={styles.confirmEyebrow}>{gift ? 'ENVANTER SANDIĞI' : 'SATIN ALMA ONAYI'}</Text>
          <Text style={styles.confirmTitle}>{chest?.name ?? CHEST_DEFAULTS[tier].name}</Text>
          <Text style={styles.confirmCopy}>{gift ? 'Sandığı açınca bir araç garajına eklenecek.' : 'Sandık envanterine eklenecek. İstediğin zaman açabilirsin.'}</Text>
          <View style={styles.confirmPriceRow}><Text style={styles.confirmPriceLabel}>{gift ? 'ENVANTER SANDIĞI' : 'SANDIK FİYATI'}</Text>
            {gift ? <Text style={styles.confirmPriceValue}>Ücretsiz</Text> : <View style={styles.tokenInline}><Image source={tokenIcon} style={styles.tokenSmall} /><Text style={styles.confirmPriceValue}>{chest?.price ?? 0}</Text></View>}</View>
          <View style={styles.confirmPriceRow}><Text style={styles.confirmBalanceLabel}>{gift ? 'MEVCUT BAKİYE' : 'SATIN ALMA SONRASI BAKİYE'}</Text>
            <View style={styles.tokenInline}><Image source={tokenIcon} style={styles.tokenSmall} /><Text style={styles.confirmBalanceValue}>{Math.max(0, (summary?.balance ?? 0) - (gift ? 0 : chest?.price ?? 0))}</Text></View></View>
          <Pressable accessibilityRole="button" accessibilityLabel={gift ? 'Envanter sandığını aç' : `${chest?.price ?? 0} TK Jetonu harca`} disabled={busy} onPress={confirmPurchase} style={styles.confirmBuy}>
            {gift ? <Text style={styles.confirmBuyText}>Sandığı aç</Text> : <View style={styles.tokenInline}><Image source={tokenIcon} style={styles.tokenSmall} /><Text style={styles.confirmBuyText}>{chest?.price ?? 0} Harca</Text></View>}
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => setConfirmOpen(false)} style={styles.confirmCancel}>
            <Text style={styles.confirmCancelText}>Vazgeç</Text>
          </Pressable>
        </View>
      </ModalScrollArea>
    </Modal>
    <SealExchangeModal visible={sealExchangeVisible} seals={summary?.seals ?? 0} balance={summary?.balance ?? 0}
      neededTokens={chest?.price} onClose={() => setSealExchangeVisible(false)}
      onFindMissions={() => router.push('/tk-event')} />
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F6F5F1' }, content: { flexGrow: 1, padding: 14, paddingBottom: 20, gap: 14 },
  autoOpening: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  autoOpeningText: { color: '#33463C', fontSize: 14, fontWeight: '700' },
  inventoryShortcut: { marginHorizontal: 14, marginTop: 9, marginBottom: 2, paddingHorizontal: 14, minHeight: 42,
    borderRadius: 8, borderWidth: 1, borderColor: '#C9AB6A', backgroundColor: '#FCF7E9',
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  inventoryShortcutText: { color: '#33463C', fontSize: 11, fontWeight: '900', letterSpacing: 0.6 },
  inventoryShortcutArrow: { color: '#A9833F', fontSize: 24 },
  intro: { minHeight: 106, backgroundColor: '#252B2F', borderRadius: 10, alignItems: 'center', flexDirection: 'row', paddingHorizontal: 16, gap: 13 },
  introCopy: { flex: 1, gap: 5 }, prestigeReveal: { backgroundColor: '#252B2F' }, introName: { color: '#F6F5F1', fontWeight: '900', fontSize: 19 },
  introSub: { color: '#C9AE76', fontWeight: '800', letterSpacing: 0.7, fontSize: 9 },
  poolInfoButton: { width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: '#C9AE76', alignItems: 'center', justifyContent: 'center' },
  poolInfoButtonText: { color: '#F6F5F1', fontSize: 21, fontWeight: '800' },
  chestShowcase: { flexGrow: 1, minHeight: 330, borderRadius: 12, overflow: 'hidden', backgroundColor: '#202A2C',
    alignItems: 'center', justifyContent: 'center', paddingVertical: 14 },
  garageShowcase: { backgroundColor: '#1D2935' },
  prestigeShowcase: { backgroundColor: '#102D27' },
  showcaseRingOuter: { position: 'absolute', width: 310, height: 310, borderRadius: 155,
    borderWidth: 1, borderColor: '#DAB66D30', backgroundColor: '#DAB66D08' },
  showcaseRingInner: { position: 'absolute', width: 240, height: 240, borderRadius: 120,
    borderWidth: 1, borderColor: '#E7C48138' },
  showcaseFloor: { position: 'absolute', bottom: 59, width: '75%', height: 2, backgroundColor: '#B6915070' },
  showcaseCaption: { color: '#DCC48E', fontSize: 10, fontWeight: '900', letterSpacing: 1.4,
    textAlign: 'center', marginTop: -12 },
  infoBackdrop: { flex: 1, backgroundColor: '#000000B8', justifyContent: 'center', paddingHorizontal: 18, paddingVertical: 18 },
  infoCard: { width: '100%', maxHeight: '88%', backgroundColor: '#F7F5F0', borderRadius: 16, overflow: 'hidden' },
  infoHeader: { backgroundColor: '#20292C', paddingHorizontal: 18, paddingTop: 12, paddingBottom: 18, gap: 5 },
  infoModalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  infoEyebrow: { color: '#D8B973', fontSize: 10, fontWeight: '900', letterSpacing: 1.4 },
  infoCloseButton: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFF18' },
  infoCloseText: { color: '#FFFFFF', fontSize: 28, lineHeight: 32 },
  infoTitle: { color: '#FFFFFF', fontSize: 23, fontWeight: '900' },
  infoDescription: { color: '#C6CECB', fontSize: 12, lineHeight: 18 },
  infoList: { flexShrink: 1 },
  infoListContent: { padding: 14, gap: 10, paddingBottom: 22 },
  infoBrandGroup: { backgroundColor: '#FFFFFF', borderRadius: 10, borderWidth: 1, borderColor: '#E5E0D6', padding: 11 },
  infoBrandTitle: { color: '#2A3536', fontSize: 13, fontWeight: '900', marginBottom: 6 },
  infoModelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12, paddingVertical: 5 },
  infoModelName: { color: '#465153', fontSize: 13, flex: 1, fontWeight: '600' },
  infoChance: { color: '#74531C', backgroundColor: '#FBF2DD', borderRadius: 6, overflow: 'hidden',
    paddingHorizontal: 8, paddingVertical: 4, fontSize: 12, fontWeight: '900', minWidth: 52, textAlign: 'center' },
  infoNote: { color: '#6E7775', fontSize: 11, lineHeight: 16, textAlign: 'center', paddingHorizontal: 8 },
  purchaseDock: { backgroundColor: '#F6F5F1', borderTopWidth: 1, borderTopColor: '#DBDAD5', paddingHorizontal: 14, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 13 },
  purchaseDockStack: { flexDirection: 'column', alignItems: 'stretch' },
  adButton: { minHeight: 48, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 9, backgroundColor: '#103C32', alignItems: 'center', justifyContent: 'center' },
  adButtonText: { color: '#fff', fontSize: 12, fontWeight: '900', textAlign: 'center' },
  purchasePrice: { minWidth: 88 }, purchasePriceLabel: { color: '#777E7E', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  purchasePriceValue: { color: '#242B2E', fontSize: 23, fontWeight: '900' }, purchaseButton: { flex: 1 },
  tokenInline: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  tokenDock: { width: 25, height: 25 }, tokenSmall: { width: 22, height: 22 },
  note: { color: '#697474', fontSize: 11, lineHeight: 17 }, primary: { borderRadius: 5, backgroundColor: '#242B2E', minHeight: 50, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14 },
  primaryText: { color: '#fff', fontWeight: '900', fontSize: 14 }, disabled: { opacity: 0.45 }, empty: { textAlign: 'center', color: '#66736D', padding: 20 },
  recovery: { backgroundColor: '#FFE9B9', padding: 13, borderRadius: 8 }, recoveryText: { color: '#755007', textAlign: 'center', fontWeight: '800' },
  discard: { alignSelf: 'center', padding: 8, marginTop: 4 }, discardText: { color: '#755007', textDecorationLine: 'underline', fontWeight: '700' },
  readyScene: { flex: 1, minHeight: 630, backgroundColor: '#151B20', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 24, paddingTop: 40, paddingBottom: 30, overflow: 'hidden' },
  readyHeading: { alignItems: 'center', gap: 10 },
  readyEyebrow: { color: '#D6B876', fontSize: 10, fontWeight: '900', letterSpacing: 1.8, textAlign: 'center' },
  readyTitle: { color: '#F6F5F1', fontSize: 29, fontWeight: '900', letterSpacing: -0.5 },
  readyCopy: { color: '#ADB7B8', fontSize: 13, lineHeight: 19, textAlign: 'center', maxWidth: 300 },
  readyDisplay: { flex: 1, minHeight: 295, width: '100%', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  displayFloor: { position: 'absolute', bottom: 30, width: '88%', height: 2, backgroundColor: '#8D774B66' },
  readyFooter: { width: '100%', alignItems: 'center', gap: 14 },
  readyHint: { color: '#9EA7A7', fontSize: 9, fontWeight: '800', letterSpacing: 1.2, textAlign: 'center' },
  readyButton: { minHeight: 56, width: '100%', borderRadius: 7, backgroundColor: '#DFC58E', alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  readyButtonText: { color: '#172023', fontSize: 15, fontWeight: '900' },
  readyButtonArrow: { position: 'absolute', right: 18, color: '#493B24', fontSize: 28, lineHeight: 30 },
  reveal: { flex: 1, backgroundColor: '#F6F5F1' }, revealContent: { flexGrow: 1 }, scene: { flex: 1, minHeight: 630, alignItems: 'center', justifyContent: 'space-between', paddingTop: 48, paddingBottom: 74, overflow: 'hidden', backgroundColor: '#151B20' },
  sceneHeading: { alignItems: 'center', gap: 15 },
  sceneEyebrow: { color: '#D6B876', fontWeight: '900', letterSpacing: 2.4, fontSize: 11 },
  sceneSteps: { flexDirection: 'row', gap: 7 }, stepOn: { width: 30, height: 3, borderRadius: 2, backgroundColor: '#E4C37B' },
  stepOff: { width: 30, height: 3, borderRadius: 2, backgroundColor: '#586068' },
  revealDisplay: { flex: 1, minHeight: 330, width: '100%', alignItems: 'center', justifyContent: 'center', position: 'relative' },
  sceneObject: { width: 310, height: 310, alignItems: 'center', justifyContent: 'center', marginTop: 40 },
  brandReveal: { position: 'absolute', top: '50%', marginTop: -20, width: 112, height: 112, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  logoPlate: { width: 108, height: 108, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: '#F0CD7C', borderRadius: 17, backgroundColor: '#14232D', shadowColor: '#FFD879', shadowOpacity: 0.8, shadowRadius: 24, shadowOffset: { width: 0, height: 0 }, elevation: 12 },
  revealCopy: { alignItems: 'center', gap: 9 },
  revealCaption: { color: '#F4EEE0', fontWeight: '900', letterSpacing: 1.4, fontSize: 17 },
  revealSubcaption: { color: '#AAB4B6', fontSize: 12, fontWeight: '600', textAlign: 'center' },
  skip: { position: 'absolute', bottom: 18, right: 19, padding: 14 }, skipText: { color: '#AFB8B9', fontWeight: '700' },
  result: { flex: 1, minHeight: 630, gap: 14, padding: 18, paddingTop: 24, paddingBottom: 18 },
  resultHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 68, gap: 10 },
  resultHeadingCopy: { flex: 1, gap: 5 },
  resultBrand: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center' },
  resultEyebrow: { color: '#9B7635', fontWeight: '800', letterSpacing: 1.8, fontSize: 10 },
  resultName: { color: '#1C2226', fontWeight: '900', fontSize: 26, lineHeight: 30 },
  vehicleStage: { width: '100%', flex: 1, minHeight: 240, position: 'relative', backgroundColor: '#EEEDE9', borderRadius: 6, overflow: 'hidden' },
  vehiclePhoto: { width: '100%', height: '100%' },
  modelLoading: { position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center', gap: 15, backgroundColor: '#EEEDE9' },
  modelLoadingText: { color: '#48535A', fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  modelFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  retryModel: { position: 'absolute', bottom: 12, backgroundColor: '#242B30', borderRadius: 7, paddingHorizontal: 15, paddingVertical: 11 },
  retryModelText: { color: '#F5F5F1', fontWeight: '800', fontSize: 11 },
  viewerHint: { position: 'absolute', right: 12, bottom: 12, backgroundColor: '#F6F5F1DD', borderRadius: 3, paddingHorizontal: 8, paddingVertical: 5 },
  viewerHintText: { color: '#5F686B', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  resultInfo: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: '#D8D9D6', paddingVertical: 15, gap: 10 },
  infoItem: { flex: 1, gap: 6 }, infoLabel: { color: '#7E8586', fontSize: 9, fontWeight: '800', letterSpacing: 0.6 },
  infoValue: { color: '#1F2528', fontSize: 12, fontWeight: '800' },
  resultBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  resultCaption: { color: '#4D5A59', fontSize: 11, fontWeight: '700' }, resultBalance: { color: '#6E7778', fontSize: 11, fontWeight: '700' },
  deliveryError: { color: '#9A3F2D', fontSize: 12, fontWeight: '700', lineHeight: 17 },
  resultButton: { minHeight: 52, backgroundColor: '#20272A', borderRadius: 4, alignItems: 'center', justifyContent: 'center', flexDirection: 'row' },
  resultButtonText: { color: '#F8F7F2', fontSize: 15, fontWeight: '800' },
  resultButtonArrow: { position: 'absolute', right: 18, color: '#D4B164', fontSize: 28, lineHeight: 30 },
  confirmBackdrop: { backgroundColor: '#000000B3', paddingHorizontal: 22, paddingVertical: 24, alignItems: 'center' },
  confirmCard: { width: '100%', maxWidth: 420, backgroundColor: '#F8F7F3', borderRadius: 12, padding: 22, gap: 12 },
  confirmEyebrow: { color: '#997638', fontSize: 10, fontWeight: '900', letterSpacing: 1.8 },
  confirmTitle: { color: '#1C2428', fontSize: 24, fontWeight: '900' },
  confirmCopy: { color: '#687274', fontSize: 13, lineHeight: 20, marginBottom: 5 },
  confirmPriceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: '#DFDFDA', paddingTop: 13, gap: 10 },
  confirmPriceLabel: { color: '#5B6669', fontSize: 11, fontWeight: '800' },
  confirmPriceValue: { color: '#1E282C', fontSize: 19, fontWeight: '900' },
  confirmBalanceLabel: { color: '#80898A', fontSize: 11, fontWeight: '800' },
  confirmBalanceValue: { color: '#5B6669', fontSize: 14, fontWeight: '800' },
  confirmBuy: { minHeight: 52, marginTop: 10, borderRadius: 5, backgroundColor: '#20272A', alignItems: 'center', justifyContent: 'center' },
  confirmBuyText: { color: '#F8F7F3', fontSize: 15, fontWeight: '900' },
  confirmCancel: { minHeight: 38, alignItems: 'center', justifyContent: 'center' },
  confirmCancelText: { color: '#536064', fontSize: 13, fontWeight: '800' },
});
