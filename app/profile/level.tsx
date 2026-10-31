import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { colors, spacing } from '@/constants/theme';
import { advancedLevelMilestones, levelProgressPercent, profileFrameUnlocks, xpRewards, xpRequiredForLevel } from '@/data/levels';
import { MAX_MARKET_VALUE_XP_BONUS } from '@/shared/progressionConfig';
import { useSelectFrameMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { PlayerXpReason, ProfileFrame } from '@/types/player';
import { notifyActionError } from '@/lib/errors';
import { GuideScrollView, GuideTarget } from '@/components/tutorial/GuideTargets';

const rewardRows: { reason: PlayerXpReason; label: string }[] = [
  { reason: 'purchase', label: 'Başarılı araç satın alma' },
  { reason: 'sale', label: 'Başarılı araç satışı' },
  { reason: 'first_sale', label: 'İlk satış bonusu' },
  { reason: 'inspection', label: 'Ekspertiz kullanımı' },
  { reason: 'sales_milestone', label: 'Her 10 başarılı satış' },
  { reason: 'achievement', label: 'Başarım tamamlama' },
];

const xpRewardLabel = (reason: PlayerXpReason) => {
  const base = xpRewards[reason];
  return reason === 'purchase' || reason === 'sale'
    ? `+${base}–${base + MAX_MARKET_VALUE_XP_BONUS} XP`
    : `+${base} XP`;
};

export default function LevelScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const selectFrame = useSelectFrameMutation();
  const selectProfileFrame = (frame: ProfileFrame) => { selectFrame({ frame }).catch((error) => notifyActionError('Çerçeve seçilemedi', error)); };
  const progress = levelProgressPercent(player.xp, player.level);
  const currentFloor = xpRequiredForLevel(player.level);
  const remainingXp = Math.max(0, player.nextLevelXp - player.xp);

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Seviye ve XP" compact onBack={() => router.back()} />
      <GuideScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>OYUNCU SEVİYESİ</Text>
          <View style={styles.heroRow}><Text style={styles.level}>{player.level}</Text><View style={styles.heroCopy}><Text style={styles.title}>{player.levelTitle}</Text><Text style={styles.xp}>{player.xp.toLocaleString(runtimeLocaleTag())} toplam XP</Text></View></View>
          <View style={styles.progress}><View style={[styles.progressFill, { width: `${progress}%` }]} /></View>
          <View style={styles.progressMeta}><Text style={styles.progressText}>{(player.xp - currentFloor).toLocaleString(runtimeLocaleTag())} XP</Text><Text style={styles.progressText}>{remainingXp.toLocaleString(runtimeLocaleTag())} XP kaldı</Text></View>
        </View>

        <GuideTarget id="profile.level.xpSources"><View><SectionTitle title="XP Kazanma Yolları" />
        <View style={styles.table}>
          {rewardRows.map((reward, index) => <View key={reward.reason} style={[styles.rewardRow, index > 0 && styles.rowBorder]}><View style={styles.rewardIcon}><AppIcon name="verified" size={15} color={colors.brandBlue} /></View><Text style={styles.rewardLabel}>{reward.label}</Text><Text style={styles.rewardAmount}>{xpRewardLabel(reward.reason)}</Text></View>)}
        </View></View></GuideTarget>
        <Text style={styles.xpHint}>Araç alım ve satış XP’si, aracın sistem piyasa değerine göre yükselir ve işlem başına en fazla 100 ek XP verir.</Text>

        <SectionTitle title="Profil Çerçeveleri" />
        <View style={styles.frames}>
          {profileFrameUnlocks.map((unlock) => {
            const unlocked = player.unlockedProfileFrames.includes(unlock.frame);
            const selected = player.profileFrame === unlock.frame;
            return <Pressable accessibilityLabel={`${unlock.label}${unlocked ? selected ? ' seçili' : ' seç' : ` Seviye ${unlock.level} kilitli`}`} key={unlock.frame} disabled={!unlocked} onPress={() => selectProfileFrame(unlock.frame)} style={[styles.frameRow, selected && styles.selectedFrame, !unlocked && styles.lockedFrame]}><PlayerAvatar style={player.avatarStyle} frame={unlock.frame} size={58} /><View style={styles.frameCopy}><Text style={styles.frameTitle}>{unlock.label}</Text><Text style={styles.frameMeta}>{unlock.requiresGallery ? `Galeri sahibi ol · Seviye ${unlock.level}` : `Seviye ${unlock.level} itibarıyla açılır`}</Text></View>{selected ? <Text style={styles.selectedText}>KULLANILIYOR</Text> : <AppIcon name={unlocked ? 'right' : 'lock'} size={14} color={unlocked ? colors.brandBlue : colors.subtle} />}</Pressable>;
          })}
        </View>

        <SectionTitle title="İleri Seviye Hedefleri" />
        <View style={styles.table}>
          {advancedLevelMilestones.map((milestone, index) => <View key={milestone.level} style={[styles.rewardRow, index > 0 && styles.rowBorder]}><View style={styles.milestoneLevel}><Text style={styles.milestoneLevelText}>{milestone.level}</Text></View><Text style={styles.rewardLabel}>{milestone.label}</Text></View>)}
        </View>

        <SectionTitle title="Son XP Hareketleri" />
        <View style={styles.table}>
          {player.xpEvents.slice(0, 10).map((event, index) => <View key={event.id} style={[styles.eventRow, index > 0 && styles.rowBorder]}><View style={styles.eventCopy}><Text style={styles.eventLabel}>{event.label}</Text><Text style={styles.eventTime}>{formatEventTime(event.createdAt)}</Text></View><Text style={styles.rewardAmount}>+{event.amount} XP</Text></View>)}
          {player.xpEvents.length === 0 && <View style={styles.empty}><Text style={styles.emptyText}>Yeni bir oyun içi işlem yaptığında XP hareketleri burada görünecek.</Text></View>}
        </View>
      </GuideScrollView>
    </ScreenSafeArea>
  );
}

function SectionTitle({ title }: { title: string }) {
  return <Text style={styles.sectionTitle}>{title}</Text>;
}

const formatEventTime = (value: string) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  hero: { padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.brandBlue },
  heroEyebrow: { color: '#C8DCE7', fontSize: 8, fontWeight: '800', letterSpacing: 0.8 },
  heroRow: { flexDirection: 'row', alignItems: 'center', marginTop: spacing.sm },
  level: { minWidth: 80, color: colors.surface, fontSize: 42, fontWeight: '900' },
  heroCopy: { flex: 1, marginLeft: spacing.md },
  title: { color: colors.surface, fontSize: 17, fontWeight: '800' },
  xp: { color: '#C8DCE7', fontSize: 9, marginTop: 4 },
  progress: { height: 7, marginTop: spacing.lg, overflow: 'hidden', backgroundColor: colors.brandBlueDark },
  progressFill: { height: '100%', backgroundColor: colors.primary },
  progressMeta: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 },
  progressText: { color: '#C8DCE7', fontSize: 8 },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.xxl, marginBottom: spacing.sm },
  table: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  rewardRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
  rowBorder: { borderTopWidth: 1, borderTopColor: colors.border },
  rewardIcon: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#D5E2E9', backgroundColor: '#F5F9FB' },
  rewardLabel: { flex: 1, color: colors.text, fontSize: 9, fontWeight: '600', marginLeft: spacing.md },
  rewardAmount: { color: colors.success, fontSize: 9, fontWeight: '800' },
  xpHint: { color: colors.muted, fontSize: 9, lineHeight: 15, marginTop: spacing.sm },
  milestoneLevel: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  milestoneLevelText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  frames: { gap: spacing.sm },
  frameRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selectedFrame: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  lockedFrame: { opacity: 0.55 },
  framePreview: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: '#BCC7CC', backgroundColor: '#F3F5F6' },
  silver: { borderColor: '#8799A3', backgroundColor: '#EDF1F3' },
  gold: { borderColor: '#B59017', backgroundColor: '#FFF8D8' },
  platinum: { borderColor: '#4E7286', backgroundColor: '#E6F0F4' },
  legend: { borderColor: '#7B4B9D', backgroundColor: '#F2EAF8' },
  frameInitials: { color: colors.brandBlueDark, fontSize: 9, fontWeight: '900' },
  frameCopy: { flex: 1, marginLeft: spacing.md },
  frameTitle: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  frameMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  selectedText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  eventRow: { minHeight: 50, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md },
  eventCopy: { flex: 1 },
  eventLabel: { color: colors.text, fontSize: 9, fontWeight: '700' },
  eventTime: { color: colors.subtle, fontSize: 7, marginTop: 3 },
  empty: { minHeight: 70, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  emptyText: { color: colors.muted, fontSize: 9, lineHeight: 14, textAlign: 'center' },
});
