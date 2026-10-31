import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { haptics } from '@/lib/haptics';
import { sfx } from '@/lib/sound';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useClaimDailyReward, useDailyReward, useWeeklyMissions } from '@/hooks/api';
import { useDailyWheel } from '@/hooks/api';
import { useDailyWheelModal } from '@/components/rewards/DailyWheelProvider';
import { WheelGlyph } from '@/components/rewards/DailyPrizeWheel';
import { errorMessage } from '@/lib/errors';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { claimableBattlePassCount, claimableMissionCount } from '@/lib/rewardReadiness';
import { useMinuteNow } from '@/hooks/useClockRefresh';

export default function RewardsScreen() {
  const router = useSafeRouter();
  const data = useDailyReward();
  const claim = useClaimDailyReward();
  const weekly = useWeeklyMissions();
  const refreshKey = useMinuteNow();
  const releaseFeatures = useQuery(api.releaseFeatures.publicState, {});
  const battlePass = useQuery(api.battlePass.status, { refreshKey });
  const wheel = useDailyWheel();
  const { openWheel } = useDailyWheelModal();
  const [busy, setBusy] = useState(false);
  // Haftalık görevlerde alınmayı bekleyen ödül sayısı (tamamlanmış ama alınmamış).
  const claimableMissions = claimableMissionCount(weekly);
  const claimableBattlePass = claimableBattlePassCount(battlePass);

  if (data === undefined || wheel === undefined) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="loading" title="Ödül takvimi yükleniyor" description="Günlük giriş ödülleri getiriliyor." /></View></ScreenSafeArea>;
  }
  if (data === null || wheel === null) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="empty" icon="lock" title="Önce profilini oluştur" description="Günlük ödüller için oyuncu profilin gerekli." /></View></ScreenSafeArea>;
  }

  const onClaim = async () => {
    if (busy || !data.canClaim) return;
    setBusy(true);
    try {
      const result = await claim({});
      haptics.success();
      sfx.success();
      Alert.alert('Günlük ödül alındı', `${result.dayIndex}. gün: +${formatPrice(result.cash)} ve +${result.xp} XP hesabına eklendi.`);
    } catch (error) {
      haptics.error();
      Alert.alert('Ödül alınamadı', errorMessage(error, 'Ödül şu anda alınamadı. Lütfen tekrar dene.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.wheelLauncher}>
          <View style={styles.wheelLauncherIcon}><WheelGlyph size={25} /></View>
          <View style={styles.wheelLauncherCopy}>
            <Text style={styles.wheelLauncherEyebrow}>GÜNLÜK ŞANS ÇARKI</Text>
            <Text style={styles.wheelLauncherTitle}>{wheel.canSpin ? 'Bugünkü ödülün hazır' : 'Bugünkü ödülünü aldın'}</Text>
            <Text style={styles.wheelLauncherMeta}>{wheel.canSpin ? 'Çarkı aç ve ödülünü kazan.' : 'Yarın yeni bir ödül için tekrar gel.'}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Şans çarkını aç" onPress={openWheel} style={({ pressed }) => [styles.openWheelButton, pressed && styles.openWheelButtonPressed]}>
            <Text style={styles.openWheelButtonText}>ÇARKI AÇ</Text>
          </Pressable>
        </View>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>HAFTALIK ÖDÜL TAKVİMİ</Text>
          <Text style={styles.heroTitle}>Her gün giriş yap, ödülünü al</Text>
          <View style={styles.streakPill}><Text style={styles.streakText}>Güncel seri: {data.streak} gün</Text></View>
        </View>

        <View style={styles.grid}>
          {data.rewards.map((reward, index) => {
            const day = index + 1;
            const claimed = data.claimedToday ? day <= data.dayIndex : day < data.dayIndex;
            const isToday = day === data.dayIndex;
            const claimableToday = isToday && data.canClaim;
            return (
              <View key={day} style={[styles.cell, day === 7 && styles.cellBig, claimed && styles.cellClaimed, claimableToday && styles.cellActive]}>
                <Text style={[styles.cellDay, claimableToday && styles.cellDayActive]}>{day}. GÜN</Text>
                <Text style={[styles.cellCash, day === 7 && styles.cellCashBig]}>{formatPrice(reward.cash)}</Text>
                <Text style={styles.cellXp}>+{reward.xp} XP</Text>
                {claimed ? <View style={styles.claimedBadge}><AppIcon name="verified" size={12} color={colors.success} /></View> : null}
                {claimableToday ? <View style={styles.todayBadge}><Text style={styles.todayBadgeText}>BUGÜN</Text></View> : null}
              </View>
            );
          })}
        </View>

        <Pressable
          accessibilityLabel="Günlük ödülü al"
          disabled={busy || !data.canClaim}
          onPress={onClaim}
          style={[styles.claimButton, (busy || !data.canClaim) && styles.claimDisabled]}
        >
          <AppIcon name="rare" size={18} color={colors.surface} />
          <Text style={styles.claimText}>{data.canClaim ? `${data.dayIndex}. Gün Ödülünü Al` : 'Bugünkü ödülü aldın · yarın tekrar gel'}</Text>
        </Pressable>

        <Pressable accessibilityLabel={`Haftalık görevleri aç${claimableMissions > 0 ? `, ${claimableMissions} ödül hazır` : ''}`} onPress={() => router.push('/missions')} style={styles.missionsLink}><AppIcon name="document" size={16} color={colors.brandBlue} /><View style={{ flex: 1 }}><Text style={styles.missionsTitle}>Haftalık Görevler</Text><Text style={styles.missionsMeta}>Al, sat ve işlem hacmini büyüt → ekstra ödül</Text></View>{claimableMissions > 0 ? <View style={styles.notifBadge}><Text style={styles.notifBadgeText}>{claimableMissions}</Text></View> : null}<AppIcon name="right" size={14} color={colors.subtle} /></Pressable>
        {releaseFeatures?.battlePass && battlePass?.active ? <Pressable accessibilityRole="button" accessibilityLabel={`Battle Pass'i aç${claimableBattlePass > 0 ? `, ${claimableBattlePass} ödül hazır` : ''}`} onPress={() => router.push('/battle-pass')} style={styles.missionsLink}><AppIcon name="trophy" size={16} color={colors.brandBlue} /><View style={{ flex: 1 }}><Text style={styles.missionsTitle}>Battle Pass</Text><Text style={styles.missionsMeta}>{claimableBattlePass > 0 ? 'Seviye ödüllerini topla' : 'Seviye yolunu ve görevleri gör'}</Text></View>{claimableBattlePass > 0 ? <View style={styles.notifBadge}><Text style={styles.notifBadgeText}>{claimableBattlePass}</Text></View> : null}<AppIcon name="right" size={14} color={colors.subtle} /></Pressable> : null}
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  wheelLauncher: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 112, marginBottom: spacing.xl, padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: '#334550', backgroundColor: '#07131B' },
  wheelLauncherIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary },
  wheelLauncherCopy: { flex: 1 },
  wheelLauncherEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  wheelLauncherTitle: { color: colors.surface, fontSize: 14, fontWeight: '900', marginTop: 4 },
  wheelLauncherMeta: { color: '#AFC0C9', fontSize: 9, lineHeight: 13, marginTop: 3 },
  openWheelButton: { minHeight: 42, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: colors.primary },
  openWheelButtonPressed: { opacity: 0.76, transform: [{ scale: 0.98 }] },
  openWheelButtonText: { color: '#111111', fontSize: 9, fontWeight: '900' },
  hero: { padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.brandBlue },
  heroEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: colors.surface, fontSize: 16, fontWeight: '900', marginTop: 6 },
  streakPill: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#0000002e' },
  streakText: { color: colors.primary, fontSize: 9, fontWeight: '900' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.lg },
  cell: { width: '31%', minHeight: 92, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  cellBig: { width: '100%', borderColor: '#D8B94D', backgroundColor: '#FFF9E2' },
  cellClaimed: { opacity: 0.55 },
  cellActive: { borderWidth: 2, borderColor: colors.brandBlue, backgroundColor: '#EEF5F8' },
  cellDay: { color: colors.subtle, fontSize: 7, fontWeight: '900', letterSpacing: 0.5 },
  cellDayActive: { color: colors.brandBlue },
  cellCash: { color: colors.ink, fontSize: 11, fontWeight: '900', marginTop: 5 },
  cellCashBig: { fontSize: 15, color: colors.primaryDark },
  cellXp: { color: colors.muted, fontSize: 8, fontWeight: '700', marginTop: 3 },
  claimedBadge: { position: 'absolute', top: 5, right: 5 },
  todayBadge: { position: 'absolute', top: 5, left: 5, paddingHorizontal: 5, paddingVertical: 2, backgroundColor: colors.brandBlue },
  todayBadgeText: { color: colors.surface, fontSize: 6, fontWeight: '900' },
  claimButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, height: 52, marginTop: spacing.xl, backgroundColor: colors.brandBlue },
  claimDisabled: { backgroundColor: colors.border },
  claimText: { color: colors.surface, fontSize: 12, fontWeight: '900' },
  missionsLink: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 54, marginTop: spacing.md, padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  missionsTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  missionsMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  notifBadge: { minWidth: 22, height: 22, paddingHorizontal: 6, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.danger },
  notifBadgeText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
});
