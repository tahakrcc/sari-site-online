import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, spacing } from '@/constants/theme';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { useSafeRouter } from '@/lib/navigation';
import { usePlayerStore } from '@/store/player';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useScreenNow } from '@/hooks/useScreenNow';
import { BRAND_MARKET_MIN_LEVEL } from '@/shared/featureUnlocks';
import { DAILY_DUEL_MIN_LEVEL } from '@/shared/dailyDuels';
import { useActivityReminders } from '@/hooks/useActivityReminders';

function ActivityCard({ title, detail, action, icon, onPress, locked = false, pending = false }: {
  title: string; detail: string; action: string; icon: AppIconName; onPress: () => void; locked?: boolean; pending?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}. ${pending ? 'Bekleyen etkinlik. ' : ''}${detail}. ${action}`} accessibilityState={{ disabled: locked }} disabled={locked} onPress={onPress}
    style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
    <View style={styles.icon}><AppIcon name={locked ? 'lock' : icon} size={28} color={colors.brandBlue} /></View>
    <View style={styles.copy}>
      <View style={styles.titleRow}><Text style={styles.cardTitle}>{title}</Text>{pending ? <View style={styles.pendingDot} accessibilityLabel="Bekleyen etkinlik" /> : null}</View>
      <Text style={styles.detail}>{detail}</Text>
      <View style={styles.actionRow}><Text style={styles.action}>{action}</Text>{!locked ? <AppIcon name="right" size={17} color={colors.brandBlue} /> : null}</View>
    </View>
  </Pressable>;
}

export default function ActivitiesScreen() {
  const router = useSafeRouter();
  const insets = useSafeAreaInsets();
  const level = usePlayerStore(state => state.player.level);
  const active = useScreenActive();
  const clock = useScreenNow(60_000, active);
  const now = Math.floor(clock / 60_000) * 60_000;
  const { quiz, duel, duelUnlocked, quizPending, duelPending } = useActivityReminders(active, level, now);
  const marketUnlocked = level >= BRAND_MARKET_MIN_LEVEL;
  const quizDetail = !quiz ? '5 araç, 5 tahmin.' : quiz.activeSessionId ? 'Yarım kalan turun seni bekliyor.'
    : !quiz.ready ? 'Yeni sorular hazırlanıyor.' : quiz.runsStarted < quiz.unlockedRuns ? `${quiz.unlockedRuns - quiz.runsStarted} turun hazır · Her doğruya ödül.`
    : quiz.unlockedRuns < 3 ? 'Reklamla ek tur açabilirsin.' : 'Bugünkü turlar tamamlandı.';
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Aktiviteler" compact onBack={() => router.back()} />
    <ScrollView style={styles.scroll} contentContainerStyle={[styles.content, Platform.OS === 'android' && { paddingBottom: spacing.xxl + Math.max(insets.bottom, 24) }]}>
      <ActivityCard title="Aracı Bil" detail={quizDetail} action={quiz?.activeSessionId ? 'Devam et' : 'Oyunu aç'} icon="car" pending={quizPending} onPress={() => router.push('/car-quiz' as never)} />
      <ActivityCard title="Günlük Düello" detail={!duelUnlocked ? `Seviye ${DAILY_DUEL_MIN_LEVEL} ile açılır.` : duel ? `${duel.paidVotesRemaining} ödüllü oy hakkın kaldı.${duel.hasMatch ? ' Eşleşmen hazır.' : ''}` : 'Araçları karşılaştır, favorine oy ver.'} action={duelUnlocked ? 'Düelloya git' : 'Seviye kilitli'} icon="duel" locked={!duelUnlocked} pending={duelPending} onPress={() => router.push('/daily-duel' as never)} />
      <ActivityCard title="Borsa" detail={marketUnlocked ? 'Markaları takip et, portföyünü yönet.' : `Seviye ${BRAND_MARKET_MIN_LEVEL} ile açılır.`} action={marketUnlocked ? 'Borsayı aç' : 'Seviye kilitli'} icon="chartUp" locked={!marketUnlocked} onPress={() => router.push('/market' as never)} />
      <ActivityCard title="Acil İlanlar" detail="Süreli fırsatları yakala." action="İlanlara göz at" icon="flame" onPress={() => router.push('/emergency-listings' as never)} />
      <ActivityCard title="Araç Fotoğraf Albümü" detail="Koleksiyonundaki araçları keşfet." action="Albümü aç" icon="rare" onPress={() => router.push('/album' as never)} />
    </ScrollView>
  </ScreenSafeArea>;
}
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  content: { padding: spacing.lg, paddingBottom: spacing.xxl, gap: spacing.md, width: '100%', maxWidth: 680, alignSelf: 'center' },
  card: { padding: spacing.lg, minHeight: 128, borderRadius: radius.sm, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary, flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  icon: { width: 48, height: 48, borderRadius: radius.sm, backgroundColor: colors.infoSoft, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 7 },
  cardTitle: { fontSize: 19, fontWeight: '800', color: colors.ink },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  pendingDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: '#D92D39' },
  detail: { fontSize: 14, lineHeight: 21, color: colors.muted },
  actionRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 5 },
  action: { fontSize: 14, fontWeight: '800', color: colors.brandBlue },
  pressed: { backgroundColor: colors.infoSoft },
});
