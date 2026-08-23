import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';
import Constants from 'expo-constants';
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

export default function SettingsScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const { signOut } = useAuthActions();
  const { haptics: hapticsOn, sound, fontScale, setHaptics, setSound, setFontScale } = useSettings();

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)/profile' as never));

  const confirmSignOut = () => {
    LocalizedAlert.alert('Çıkış yapılsın mı?', 'Hesabından çıkış yapacaksın.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Çıkış yap', style: 'destructive', onPress: () => signOut() },
    ]);
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Ayarlar" compact onBack={goBack} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Profil özeti — dokununca profil bilgilerini düzenle */}
        <Pressable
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

        <Text style={styles.sectionTitle}>OYUN HİSSİ</Text>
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
            last
          />
        </View>
        <Pressable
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
          <View style={styles.segments}>
            {FONT_SCALES.map((scale, i) => (
              <Pressable
                key={scale}
                accessibilityLabel={`Yazı boyutu ${['Normal', 'Büyük', 'Daha Büyük'][i]}`}
                onPress={() => setFontScale(scale)}
                style={[styles.segment, fontScale === scale && styles.segmentActive]}
              >
                <Text style={[styles.segmentText, { fontSize: 11 * scale }, fontScale === scale && styles.segmentTextActive]}>A</Text>
                <Text style={[styles.segmentLabel, fontScale === scale && styles.segmentTextActive]}>{['Normal', 'Büyük', 'Daha Büyük'][i]}</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Text style={styles.sectionTitle}>HESAP</Text>
        <View style={styles.card}>
          <LinkRow icon="profile" title="Profil bilgileri" desc="Görünen ad, kullanıcı adı ve dil." onPress={() => router.push('/profile/edit')} />
          <LinkRow icon="document" title="Yasal bilgiler" desc="Koşullar, Gizlilik / KVKK ve destek politikası." onPress={() => router.push('/legal')} last />
        </View>

        <Pressable accessibilityLabel="Çıkış yap" onPress={confirmSignOut} style={({ pressed }) => [styles.signOut, pressed && styles.pressed]}>
          <Text style={styles.signOutText}>Çıkış Yap</Text>
        </Pressable>

        <Text style={styles.version}>Sürüm {Constants.expoConfig?.version ?? '1.0.0'}</Text>
      </ScrollView>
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
      <Switch value={value} onValueChange={onValueChange} trackColor={{ false: '#C9D4DA', true: colors.brandBlue }} thumbColor={colors.surface} />
    </View>
  );
}

function LinkRow({ icon, title, desc, onPress, last }: { icon: AppIconName; title: string; desc: string; onPress: () => void; last?: boolean }) {
  return (
    <Pressable accessibilityLabel={title} onPress={onPress} style={({ pressed }) => [styles.row, !last && styles.rowBorder, pressed && styles.pressed]}>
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
  pressed: { opacity: 0.7 },
  profileCard: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  profileCopy: { flex: 1, minWidth: 0 },
  profileName: { color: colors.ink, fontSize: 14, fontWeight: '900' },
  profileMeta: { color: colors.muted, fontSize: 10, marginTop: 3 },
  editPill: { paddingHorizontal: 10, paddingVertical: 5, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  editPillText: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  sectionTitle: { color: colors.subtle, fontSize: 8, fontWeight: '900', letterSpacing: 0.8, marginTop: spacing.sm },
  card: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  rowBorder: { borderBottomWidth: 1, borderBottomColor: colors.border },
  rowIcon: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F1F7FA' },
  rowCopy: { flex: 1, minWidth: 0 },
  rowTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  rowDesc: { color: colors.muted, fontSize: 9, lineHeight: 13, marginTop: 3 },
  fontRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingTop: spacing.md },
  segments: { flexDirection: 'row', gap: 6, padding: spacing.md },
  segment: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: '#F7F9FA' },
  segmentActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  segmentText: { color: colors.muted, fontWeight: '900' },
  segmentLabel: { color: colors.muted, fontSize: 8, fontWeight: '800' },
  segmentTextActive: { color: colors.primary },
  previewButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: 12, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  previewText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', letterSpacing: 0.4 },
  signOut: { alignItems: 'center', paddingVertical: 14, borderWidth: 1, borderColor: colors.danger, backgroundColor: colors.surface, marginTop: spacing.sm },
  signOutText: { color: colors.danger, fontSize: 12, fontWeight: '900' },
  version: { color: colors.subtle, fontSize: 9, textAlign: 'center', marginTop: spacing.xs },
});
