import { isAdminRole } from '@/shared/roles';
import { useConvexAuth, useQuery, useMutation } from 'convex/react';
import { makeFunctionReference } from 'convex/server';
import type { NotificationPreferences } from '@/shared/notificationPreferences';
import { notificationGroups, notificationGroupEnabled, type NotificationGroup } from '@/shared/notificationPreferences';
import { formatModelLoadMetrics, resetModelLoadMetrics } from '@/lib/modelLoadMetrics';
import { formatFlowPerformance, resetFlowPerformance } from '@/lib/flowPerformance';
import { clearUnusedModelCache, getModelCacheUsage, type ModelCacheUsage } from '@/lib/vehicleModelCache';
import { clearUnusedGalleryCache, getGalleryCacheUsage } from '@/lib/galleryAssetCache';
import { useFocusEffect } from 'expo-router';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import * as Linking from 'expo-linking';
import { storeRatingUrl } from '@/lib/storeLinks';
import { useAuthActions } from '@convex-dev/auth/react';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { colors, spacing } from '@/constants/theme';
import { usePlayerStore } from '@/store/player';
import { useSettings, FONT_SCALES } from '@/store/settings';
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import { LocalizedAlert } from '@/lib/localizedAlert';
import { useClearMyPushTokensMutation, useRegisterPushTokenMutation, useUnregisterPushTokenMutation } from '@/hooks/api';
import {
  ensureDevicePushRegistration,
  pushAvailable,
  requestPushPermission,
  unregisterDevicePushRegistration,
  usePushRegistrationState,
} from '@/lib/pushRegistrationDevice';
import { AccountDeletionDialog } from '@/components/account/account-deletion-dialog';
import { useDailyWheelModal } from '@/components/rewards/DailyWheelProvider';

const ACCESSIBLE_DANGER = '#C43C3C';
const cacheSize = (bytes: number) => `${(bytes / (1024 * 1024)).toLocaleString('tr-TR', { maximumFractionDigits: 1 })} MiB`;

export default function SettingsScreen() {
  const auth = useConvexAuth();
  const notificationPrefs = useQuery(makeFunctionReference<'query', Record<string,never>, NotificationPreferences>('notificationPreferences:mine'), auth.isAuthenticated ? {} : 'skip');
  const saveNotificationGroup = useMutation(makeFunctionReference<'mutation', {group:NotificationGroup;enabled:boolean}, null>('notificationPreferences:setGroup'));
  const [prefBusy, setPrefBusy] = useState(false);
  const changePreference = async (group:NotificationGroup,enabled:boolean) => {
    if(prefBusy)return;
    setPrefBusy(true);
    try { await saveNotificationGroup({group,enabled}); }
    catch { LocalizedAlert.alert('Kaydedilemedi','Bağlantını kontrol edip tekrar dene.'); }
    finally { setPrefBusy(false); }
  };
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const { openFeedback, feedbackSubmitted } = useDailyWheelModal();
  const { signOut } = useAuthActions();
  const registerPushToken = useRegisterPushTokenMutation();
  const unregisterPushToken = useUnregisterPushTokenMutation();
  const clearMyPushTokens = useClearMyPushTokensMutation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [cacheUsage, setCacheUsage] = useState<ModelCacheUsage | null>(null);
  const refreshCacheUsage = useCallback(() => {
    try {
      const models = getModelCacheUsage();
      const gallery = getGalleryCacheUsage();
      setCacheUsage({ bytes: models.bytes + gallery.bytes, protectedBytes: models.protectedBytes + gallery.protectedBytes, downloading: models.downloading + gallery.downloading });
    }
    catch { setCacheUsage(null); }
  }, []);
  useFocusEffect(useCallback(() => {
    if (Platform.OS !== 'web') refreshCacheUsage();
  }, [refreshCacheUsage]));

  const confirmCacheCleanup = () => {
    refreshCacheUsage();
    LocalizedAlert.alert('3D önbelleği temizlensin mi?',
      'Araç 3D dosyaları tekrar açıldığında yeniden indirilecek. Galeri binası uygulama dosyalarından yeniden hazırlanacak. Açık 3D görünümleri ve devam eden indirmeler korunur. Oyun ilerlemen silinmez.', [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Temizle', onPress: () => {
          try {
            const models = clearUnusedModelCache();
            const gallery = clearUnusedGalleryCache();
            const usage = { bytes: models.usage.bytes + gallery.usage.bytes, protectedBytes: models.usage.protectedBytes + gallery.usage.protectedBytes, downloading: models.usage.downloading + gallery.usage.downloading };
            setCacheUsage(usage);
            const failedFiles = models.failedFiles + gallery.failedFiles;
            LocalizedAlert.alert(failedFiles ? 'Önbellek kısmen temizlendi' : 'Önbellek temizlendi',
              `${cacheSize(models.removedBytes + gallery.removedBytes)} alan boşaltıldı. Kalan: ${cacheSize(usage.bytes)}.`
              + (usage.protectedBytes > 0 || usage.downloading > 0 ? ' Açık 3D görünümleri ve devam eden indirmeler korundu.' : '')
              + (failedFiles ? ' Bazı dosyalar silinemedi; tekrar deneyebilirsin.' : ''));
          } catch {
            refreshCacheUsage();
            LocalizedAlert.alert('Önbellek temizlenemedi', 'Depolama bilgisine erişilemedi. Lütfen tekrar dene.');
          }
        } },
      ]);
  };
  const pushPhase = usePushRegistrationState((state) => state.accountId === player.id ? state.phase : 'idle');
  const { haptics: hapticsOn, sound, celebration, notifications, fontScale, setHaptics, setSound, setCelebration, setNotifications, setFontScale } = useSettings();
  const { width, fontScale: systemFontScale } = useWindowDimensions();
  const compactLayout = width <= 360 || systemFontScale >= 1.3 || fontScale >= 1.3;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as never));

  const confirmSignOut = () => {
    LocalizedAlert.alert('Çıkış yapılsın mı?', 'Hesabından çıkış yapacaksın.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: () => { void (async () => {
        let pushCleanupFailed = false;
        try {
          if (pushAvailable()) await unregisterDevicePushRegistration(player.id, unregisterPushToken, clearMyPushTokens);
        } catch {
          // Ağ hatası kullanıcının hesabından çıkmasını engellememeli.
          // Yerel bildirim tercihini kapat; eski kayıt hesaba yeniden girilince temizlenebilir.
          pushCleanupFailed = true;
        }
        try {
          await signOut();
          setNotifications(false);
          if (pushCleanupFailed) {
            LocalizedAlert.alert('Bildirim kaydı temizlenemedi', 'Çıkış yaptın. İnternet bağlantısı gelene kadar bu cihaza eski hesaptan bildirim gelebilir. Bağlantı kurulduğunda hesabına yeniden girip bildirimleri kapatabilirsin.');
          }
        } catch {
          LocalizedAlert.alert('Çıkış yapılamadı', 'Lütfen biraz sonra yeniden dene.');
        }
      })(); } },
    ]);
  };

  const changeNotifications = async (enabled: boolean) => {
    if (pushBusy) return;
    if (!pushAvailable()) {
      LocalizedAlert.alert('Bildirimler', Platform.OS === 'web'
        ? 'Push bildirimleri yalnızca iOS ve Android uygulamasında kullanılabilir.'
        : 'Push bildirimlerini denemek için Expo Go yerine uygulama derlemesini aç.');
      return;
    }
    setPushBusy(true);
    let registrationRequested = false;
    try {
      if (!enabled) {
        setNotifications(false);
        await unregisterDevicePushRegistration(player.id, unregisterPushToken, clearMyPushTokens);
        return;
      }
      if (!await requestPushPermission()) {
        setNotifications(false);
        await Linking.openSettings();
        return;
      }
      // This is the desired setting. The row shows registration progress until
      // both Expo token retrieval and the server mutation have succeeded.
      setNotifications(true);
      registrationRequested = true;
      await ensureDevicePushRegistration(player.id, registerPushToken, unregisterPushToken);
    } catch {
      if (enabled && !registrationRequested) {
        LocalizedAlert.alert('Bildirim izni kontrol edilemedi', 'Lütfen biraz sonra yeniden dene.');
      } else {
        LocalizedAlert.alert('Bildirim kaydı bekliyor', enabled
          ? 'Cihaz kaydı tamamlanamadı. Bağlantı geldiğinde otomatik yeniden denenecek.'
          : 'Sunucu kaydı kaldırılamadı. Bağlantı geldiğinde otomatik yeniden denenecek.');
      }
    } finally {
      setPushBusy(false);
    }
  };

  const pushDescription = notifications
    ? pushPhase === 'registered'
      ? 'Teklif, satış, mesaj ve ödül bildirimleri bu cihazda açık.'
      : pushPhase === 'retrying'
        ? 'Cihaz kaydı tamamlanmadı; bağlantı geldiğinde yeniden denenecek.'
        : 'Cihaz kaydı yapılıyor; tamamlanana kadar bildirimler gelmeyebilir.'
    : pushPhase === 'removal-retrying'
      ? 'Sunucu kaydı henüz kaldırılamadı; bağlantı geldiğinde yeniden denenecek.'
      : pushPhase === 'unregistering'
        ? 'Cihaz kaydı kaldırılıyor.'
      : 'Teklif, satış, mesaj ve ödül bildirimlerini cihazında gösterir.';

  const openStoreRating = async () => {
    const url = storeRatingUrl(Platform.OS);
    try {
      await Linking.openURL(url);
    } catch {
      LocalizedAlert.alert('Mağaza açılamadı', 'Bağlantıyı şu anda açamıyoruz. Lütfen daha sonra tekrar dene.');
    }
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Ayarlar" compact hideActions onBack={goBack} />
      <ScrollView
        contentContainerStyle={[styles.content, compactLayout && styles.contentCompact]}
        contentInsetAdjustmentBehavior="automatic"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.sectionTitle}>PROFİL</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Profil bilgilerini düzenle"
          onPress={() => router.push('/profile/edit')}
          style={({ pressed }) => [styles.profileCard, pressed && styles.pressed]}
        >
          <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={52} />
          <View style={styles.profileCopy}>
            <Text style={styles.profileName}>{player.displayName}</Text>
            <Text style={styles.profileMeta}>@{player.username} · Sv {player.level}</Text>
          </View>
          <View style={styles.editPill}>
            <Text style={styles.editPillText}>DÜZENLE</Text>
          </View>
        </Pressable>

        <Text style={styles.sectionTitle}>BİLDİRİMLER</Text>
        <View style={styles.card}>
          <ToggleRow
            icon="bell"
            title="Bildirimler"
            desc={pushDescription}
            value={notifications}
            disabled={pushBusy || pushPhase === 'registering' || pushPhase === 'unregistering'}
            onValueChange={(value) => { void changeNotifications(value); }}
            last
          />
        </View>

        {auth.isAuthenticated && <View style={styles.card}>
          {Object.entries(notificationGroups).map(([key, group]) => <ToggleRow
            key={key}
            icon="bell"
            title={group.title}
            desc={group.description}
            value={notificationGroupEnabled(notificationPrefs, key as NotificationGroup)}
            disabled={prefBusy || !notificationPrefs}
            onValueChange={(enabled) => void changePreference(key as NotificationGroup, enabled)}
          />)}
          <View style={styles.preferenceNotice}>
            <Text style={styles.preferenceNoticeText}>Güvenlik, ödeme ve işlem sonuçları uygulama içinde görünmeye devam eder. Telefon bildirimleri ayrıca cihaz izni gerektirir.</Text>
          </View>
        </View>}
        <Text style={styles.sectionTitle}>SES VE GERİ BİLDİRİM</Text>
        <View style={styles.card}>
          <ToggleRow
            icon="bell"
            title="Titreşim"
            desc="Satın alma, teklif ve ödül anlarında dokunsal geri bildirim."
            value={hapticsOn}
            onValueChange={(v) => { setHaptics(v); if (v) haptics.tap(); }}
          />

          <ToggleRow
            icon="message"
            title="Ses efektleri"
            desc="Başarı seslerini aç/kapat."
            value={sound}
            onValueChange={(v) => { setSound(v); if (v) sfx.success(); }}
          />

          <ToggleRow
            icon="verified"
            title="Satın alma efekti"
            desc="Araç satın alınca kısa 3D stüdyo kutlamasını aç/kapat."
            value={celebration}
            onValueChange={(v) => { setCelebration(v); if (v) { haptics.success(); sfx.success(); } }}
            last
          />
        </View>
        <Text style={styles.sectionTitle}>GÖRÜNÜM</Text>
        <View style={styles.card}>
          <View style={styles.fontRow}>
            <View style={styles.rowIcon}><AppIcon name="document" size={17} color={colors.brandBlue} /></View>
            <View style={styles.rowCopy}>
              <Text style={styles.rowTitle}>Yazı boyutu</Text>
              <Text style={styles.rowDesc}>Uygulama genelinde metin boyutu.</Text>
            </View>
          </View>
          <View style={[styles.segments, compactLayout && styles.segmentsCompact]}>
            {FONT_SCALES.map((scale, i) => (
              <Pressable
                key={scale}
                accessibilityRole="radio"
                accessibilityLabel={`Yazı boyutu ${['Normal', 'Büyük', 'Daha Büyük'][i]}`}
                accessibilityState={{ checked: fontScale === scale }}
                onPress={() => setFontScale(scale)}
                style={[styles.segment, fontScale === scale && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, { fontSize: 11 * scale }, fontScale === scale && styles.segmentTextActive]}>A</Text>
                <Text style={[styles.segmentLabel, fontScale === scale && styles.segmentTextActive]}>{['Normal', 'Büyük', 'Daha Büyük'][i]}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Text style={styles.sectionTitle}>GİZLİLİK VE GÜVENLİK</Text>
        <View style={styles.card}>
          <LinkRow icon="shield" title="Engellenen oyuncular" desc="Engellediğin hesapları görüntüle ve yönet." onPress={() => router.push('/blocked')} />
          <LinkRow icon="warning" title="Şikâyetlerim" desc="Gönderdiğin bildirimlerin durumunu takip et." onPress={() => router.push('/my-reports')} last />
        </View>

        <Text style={styles.sectionTitle}>YARDIM VE YASAL</Text>
        <View style={styles.card}>
          <LinkRow
            icon="star"
            title="Oyunu Değerlendir"
            desc={feedbackSubmitted ? 'Geri bildirimin alındı; tek seferlik ödülün hesabına eklendi.' : 'Fikrini paylaş; ilk gönderimde 250.000 ₺ ve 50 XP kazan.'}
            onPress={openFeedback}
          />
          <LinkRow
            icon="star"
            title="Mağazada Puan Ver"
            desc="App Store veya Play Store sayfasını açar. Oyun içi ödülden bağımsızdır."
            onPress={() => { void openStoreRating(); }}
          />
          <LinkRow
            icon="message"
            title="Destek"
            desc="Bir sorun bildir veya oyun yöneticisiyle özel olarak konuş."
            onPress={() => router.push('/support' as never)}
          />
          <LinkRow icon="document" title="Yasal bilgiler" desc="Koşullar, Gizlilik / KVKK ve destek politikası." onPress={() => router.push('/legal')} last />
        </View>

        {Platform.OS !== 'web' ? <>
          <Text style={styles.sectionTitle}>DEPOLAMA</Text>
          <View style={styles.card}>
            <LinkRow icon="document" title="3D önbelleği" desc={cacheUsage
              ? `Araç ve galeri: ${cacheSize(cacheUsage.bytes)} · Sen temizleyene kadar saklanır. Bilgiyi yenilemek için dokun.`
              : 'Depolama bilgisi okunamadı. Yeniden denemek için dokun.'} onPress={refreshCacheUsage} />
            <LinkRow icon="car" title="3D önbelleğini temizle" desc="Araç ve galeri modelleri gerektiğinde yeniden indirilir. Açık görünümler korunur." onPress={confirmCacheCleanup} last />
          </View>
        </> : null}

        {isAdminRole(player.role) ? <>
          <Text style={styles.sectionTitle}>YÖNETİCİ</Text>
          <View style={styles.card}>
            <LinkRow icon="document" title="3D yükleme ölçümü" desc="Bu cihazdaki oturumun indirme ve açılış özeti." onPress={() => {
              LocalizedAlert.alert('3D yükleme ölçümü', formatModelLoadMetrics(), [
                { text: 'Kapat', style: 'cancel' },
                { text: 'Ölçümü sıfırla', onPress: () => { resetModelLoadMetrics(); } },
              ]);
            }} />
            <LinkRow icon="document" title="Galeri, albüm ve reklam süreleri" desc="Bu cihazdaki oturumun p50/p95 süreleri." last onPress={() => {
              LocalizedAlert.alert('Akış süreleri', formatFlowPerformance(), [
                { text: 'Kapat', style: 'cancel' },
                { text: 'Ölçümü sıfırla', onPress: () => { resetFlowPerformance(); } },
              ]);
            }} />
          </View>
        </> : null}

        <Text style={styles.sectionTitle}>HESAP İŞLEMLERİ</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Çıkış yap" onPress={confirmSignOut} style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
          <Text style={styles.signOutText}>Çıkış Yap</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Hesabı sil" onPress={() => setDeleteOpen(true)} style={({ pressed }) => [styles.deleteAccount, pressed && styles.pressed]}>
          <Text style={styles.deleteAccountText}>Hesabımı Sil</Text>
          <Text style={styles.deleteAccountDesc}>Hesabı kapatma ve 30 günlük kurtarma sürecini başlatır.</Text>
        </Pressable>

        <Text style={styles.version}>Sürüm {Constants.expoConfig?.version ?? '1.0.0'}</Text>
      </ScrollView>
      <AccountDeletionDialog visible={deleteOpen} onClose={() => setDeleteOpen(false)} />
    </ScreenSafeArea>
  );
}

function ToggleRow({ icon, title, desc, value, onValueChange, disabled, last }: { icon: AppIconName; title: string; desc: string; value: boolean; onValueChange: (v: boolean) => void; disabled?: boolean; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <View style={styles.rowIcon}><AppIcon name={icon} size={17} color={colors.brandBlue} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        accessibilityHint={desc}
        accessibilityState={{ checked: value }}
        value={value}
        disabled={disabled}
        onValueChange={onValueChange}
        trackColor={{ false: '#C9D4DA', true: colors.brandBlue }}
        thumbColor={colors.surface}
      />
    </View>
  );
}

function LinkRow({ icon, title, desc, onPress, last }: { icon: AppIconName; title: string; desc: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && styles.pressed]}>
      <View style={styles.rowIcon}><AppIcon name={icon} size={17} color={colors.brandBlue} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <AppIcon name="right" size={15} color={colors.subtle} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
  contentCompact: { paddingHorizontal: spacing.md },
  pressed: { opacity: 0.7 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  profileCopy: { flex: 1, minWidth: 0 },
  profileName: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  profileMeta: { color: colors.muted, fontSize: 10, marginTop: 3 },
  editPill: { paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  editPillText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  sectionTitle: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.8, marginTop: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F1F7FA' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  rowDesc: { color: colors.muted, fontSize: 9, lineHeight: 13, marginTop: 3 },
  preferenceNotice: { padding: spacing.md, backgroundColor: '#F1F7FA' },
  preferenceNoticeText: { color: colors.muted, fontSize: 11, lineHeight: 16 },
  fontRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  segments: { flexDirection: 'row', gap: 6, padding: spacing.md },
  segmentsCompact: { flexDirection: 'column' },
  segment: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: spacing.xs, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  segmentActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  segmentText: { color: colors.muted, fontWeight: '900' },
  segmentLabel: { color: colors.muted, fontSize: 9, fontWeight: '800', textAlign: 'center' },
  segmentTextActive: { color: colors.primary },
  signOut: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderWidth: 1, borderColor: ACCESSIBLE_DANGER, backgroundColor: colors.surface, marginTop: spacing.sm },
  signOutText: { color: ACCESSIBLE_DANGER, fontSize: 12, fontWeight: '900' },
  deleteAccount: { minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  deleteAccountText: { color: ACCESSIBLE_DANGER, fontSize: 11, fontWeight: '900' },
  deleteAccountDesc: { color: colors.muted, fontSize: 8, lineHeight: 12, textAlign: 'center', marginTop: 3 },
  version: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: spacing.xs },
});
