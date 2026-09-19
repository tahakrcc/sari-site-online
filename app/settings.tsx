import { useSafeRouter } from '@/lib/navigation';
import { Platform, Pressable, ScrollView, StyleSheet, Switch, View, useWindowDimensions } from 'react-native';
import { useState } from 'react';
import Constants from 'expo-constants';
import * as Clipboard from 'expo-clipboard';
import { performanceReport } from '@/lib/performance';
import * as Notifications from 'expo-notifications';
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
import { useUnregisterPushTokenMutation } from '@/hooks/api';
import { AccountDeletionDialog } from '@/components/account/account-deletion-dialog';

const ACCESSIBLE_DANGER = '#C43C3C';

export default function SettingsScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const { signOut } = useAuthActions();
  const unregisterPushToken = useUnregisterPushTokenMutation();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const { haptics: hapticsOn, sound, celebration, notifications, fontScale, setHaptics, setSound, setCelebration, setNotifications, setFontScale } = useSettings();
  const { width, fontScale: systemFontScale } = useWindowDimensions();
  const compactLayout = width <= 360 || systemFontScale >= 1.3 || fontScale >= 1.3;

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as never));

  const confirmSignOut = () => {
    LocalizedAlert.alert('Çıkış yapılsın mı?', 'Hesabından çıkış yapacaksın.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  const changeNotifications = async (enabled: boolean) => {
    if (!enabled) {
      if (Platform.OS !== 'web') {
        try {
          const projectId =
            (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId
            ?? (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
          const current = await Notifications.getPermissionsAsync();
          if (current.status === 'granted') {
            const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
            if (token.data) await unregisterPushToken({ token: token.data });
          }
        } catch {
          LocalizedAlert.alert('Bildirim tercihi', 'Cihaz kaydı kaldırılamadı. İnternet bağlantını kontrol edip tekrar dene.');
          return;
        }
      }
      setNotifications(false);
      return;
    }
    if (Platform.OS === 'web') {
      LocalizedAlert.alert('Bildirimler', 'Push bildirimleri yalnızca iOS ve Android uygulamasında kullanılabilir.');
      return;
    }
    const current = await Notifications.getPermissionsAsync();
    const permission = current.status === 'granted' ? current : await Notifications.requestPermissionsAsync();
    if (permission.status !== 'granted') {
      setNotifications(false);
      LocalizedAlert.alert('Bildirim izni verilmedi', 'Teklif, satış ve ödül bildirimlerini almak için cihaz ayarlarından bildirim izni verebilirsin.');
      return;
    }
    setNotifications(true);
  };

  return (
    <View style={styles.screen}>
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
            <Text style={styles.profileName} numberOfLines={1}>{player.displayName}</Text>
            <Text style={styles.profileMeta} numberOfLines={1}>@{player.username} · Sv {player.level}</Text>
          </View>
          <View style={styles.editPill}>
            <Text style={styles.editPillText}>DÜZENLE</Text>
          </View>
        </Pressable>

        <Text style={styles.sectionTitle}>BİLDİRİMLER</Text>
        <View style={styles.card}>
          <ToggleRow
            icon="bell"
            title="Push bildirimleri"
            desc="Teklif, satış, mesaj ve ödül gelişmelerini cihazında gösterir."
            value={notifications}
            onValueChange={(value) => { void changeNotifications(value); }}
            last
          />
        </View>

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
            desc='Araç alınca ekrandaki "SATIN ALINDI" kutlama damgasını aç/kapat.'
            value={celebration}
            onValueChange={(v) => { setCelebration(v); if (v) { haptics.success(); sfx.success(); } }}
            last
          />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Animasyon, ses ve titreşimi önizle"
          onPress={() => { haptics.success(); sfx.success(); }}
          style={({ pressed }) => [styles.previewButton, pressed && styles.pressed]}
        >
          <AppIcon name="rare" size={15} color={colors.brandBlue} />
          <Text style={styles.previewText}>ÖNİZLE</Text>
        </Pressable>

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
            icon="message"
            title="Destek"
            desc="Bir sorun bildir veya oyun yöneticisiyle özel olarak konuş."
            onPress={() => router.push('/support' as never)}
          />
          <LinkRow icon="document" title="Yasal bilgiler" desc="Koşullar, Gizlilik / KVKK ve destek politikası." onPress={() => router.push('/legal')} last />
          <LinkRow icon="chartUp" title="Hız raporunu kopyala" desc="Bu oturumdaki yükleme süreleri; hesap veya fotoğraf bilgisi içermez." onPress={() => {
            void Clipboard.setStringAsync(performanceReport()).then(() => LocalizedAlert.alert('Rapor kopyalandı', 'Yükleme sürelerini destek mesajına yapıştırabilirsin.')).catch(() => LocalizedAlert.alert('Kopyalanamadı', 'Lütfen tekrar dene.'));
          }} last />
        </View>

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
    </View>
  );
}

function ToggleRow({ icon, title, desc, value, onValueChange, last }: { icon: AppIconName; title: string; desc: string; value: boolean; onValueChange: (v: boolean) => void; last?: boolean }) {
  return (
    <View style={[styles.row, !last && styles.rowBorder]}>
      <View style={styles.rowIcon}><AppIcon name={icon} size={17} color={colors.brandBlue} /></View>
      <View style={styles.rowCopy}>
        <Text style={styles.rowTitle}>{title}</Text>
        <Text style={styles.rowDesc}>{desc}</Text>
      </View>
      <Switch
        accessibilityLabel={title}
        accessibilityState={{ checked: value }}
        value={value}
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
  fontRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  segments: { flexDirection: 'row', gap: 6, padding: spacing.md },
  segmentsCompact: { flexDirection: 'column' },
  segment: { flex: 1, minHeight: 52, alignItems: 'center', justifyContent: 'center', gap: 3, paddingHorizontal: spacing.xs, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  segmentActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  segmentText: { color: colors.muted, fontWeight: '900' },
  segmentLabel: { color: colors.muted, fontSize: 9, fontWeight: '800', textAlign: 'center' },
  segmentTextActive: { color: colors.primary },
  previewButton: { minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: 12, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  previewText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  signOut: { minHeight: 48, alignItems: 'center', justifyContent: 'center', paddingVertical: 14, borderWidth: 1, borderColor: ACCESSIBLE_DANGER, backgroundColor: colors.surface, marginTop: spacing.sm },
  signOutText: { color: ACCESSIBLE_DANGER, fontSize: 12, fontWeight: '900' },
  deleteAccount: { minHeight: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md, paddingVertical: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  deleteAccountText: { color: ACCESSIBLE_DANGER, fontSize: 11, fontWeight: '900' },
  deleteAccountDesc: { color: colors.muted, fontSize: 8, lineHeight: 12, textAlign: 'center', marginTop: 3 },
  version: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: spacing.xs },
});
