import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { BP_ACTIVITY_XP } from '@/shared/battlePass';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useClaimWeeklyMission, useWeeklyMissions } from '@/hooks/api';
import { useMinuteNow } from '@/hooks/useClockRefresh';
import { errorMessage } from '@/lib/errors';

export default function MissionsScreen() {
  const router = useSafeRouter();
  const data = useWeeklyMissions();
  const bpStatus = useQuery(api.battlePass.status, {});
  const claim = useClaimWeeklyMission();
  const [busy, setBusy] = useState<string | null>(null);
  const now = useMinuteNow();

  if (data === undefined) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Haftalık Görevler" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="loading" title="Görevler yükleniyor" description="Bu haftanın görevleri ve ilerlemen getiriliyor." /></View></ScreenSafeArea>;
  }
  if (data === null) {
    return <ScreenSafeArea style={styles.screen}><MarketHeader title="Haftalık Görevler" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="empty" icon="lock" title="Önce profilini oluştur" description="Görevler için oyuncu profilin gerekli." /></View></ScreenSafeArea>;
  }

  const onClaim = async (missionId: string) => {
    if (busy) return;
    setBusy(missionId);
    try {
      const result = await claim({ missionId });
      Alert.alert('Görev ödülü alındı', `+${formatPrice(result.cash)} ve +${result.xp} XP hesabına eklendi.${bpStatus?.active ? ` Ayrıca +${BP_ACTIVITY_XP.weeklyMission} BP XP kazandın.` : ''}${result.promotionHours ? ` Ayrıca ${result.promotionHours} saatlik öne çıkarma jetonu kazandın.` : ''}`);
    } catch (error) {
      Alert.alert('Ödül alınamadı', errorMessage(error, 'Ödül şu anda alınamadı. Lütfen tekrar dene.'));
    } finally {
      setBusy(null);
    }
  };

  const done = data.missions.filter((m) => m.claimed).length;

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Haftalık Görevler" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>HER HAFTA YENİLENİR</Text>
          <Text style={styles.heroTitle}>Görevleri tamamla, ödülleri topla</Text>
          <View style={styles.difficultyBadge}><Text style={styles.difficultyText}>GÖREV SEVİYESİ · {data.difficultyLabel.toLocaleUpperCase('tr-TR')}</Text></View>
          <Text style={styles.heroCount}>{done}/{data.missions.length} görev tamamlandı</Text>
        </View>

        {data.missions.map((mission) => {
          const pct = Math.min(100, Math.round((mission.progress / mission.target) * 100));
          const isVolume = mission.metric === 'volume';
          const progressLabel = isVolume ? `${formatPrice(mission.progress)} / ${formatPrice(mission.target)}` : `${mission.progress} / ${mission.target}`;
          const waiting = Boolean(mission.availableFrom && now < mission.availableFrom);
          const expired = Boolean(mission.expiresAt && now >= mission.expiresAt);
          const ready = mission.completed && !mission.claimed && !expired;
          const timeLabel = mission.special && mission.availableFrom && mission.expiresAt
            ? waiting
              ? `Başlamasına ${remainingTime(mission.availableFrom - now)}`
              : expired
                ? 'Süre doldu'
                : `${remainingTime(mission.expiresAt - now)} kaldı`
            : null;
          return (
            <View key={mission.id} style={[styles.card, mission.special && styles.specialCard, ready && styles.cardReady]}>
              {mission.special ? <View style={styles.specialHead}><AppIcon name="rare" size={13} color={colors.primaryDark} /><Text style={styles.specialLabel}>SÜRPRİZ · SÜRELİ GÖREV</Text><Text style={styles.specialTime}>{timeLabel}</Text></View> : null}
              <View style={styles.cardTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{mission.title}{ready ? ' · ÖDÜL HAZIR' : ''}</Text>
                  <Text style={styles.cardDesc}>{mission.description}</Text>
                </View>
                <View style={styles.reward}><Text style={styles.rewardCash}>{formatPrice(mission.cash)}</Text><Text style={styles.rewardXp}>+{mission.xp} XP</Text>{bpStatus?.active ? <Text style={styles.rewardXp}>+{BP_ACTIVITY_XP.weeklyMission} BP XP</Text> : null}{mission.promotionHours ? <Text style={styles.tokenReward}>+{mission.promotionHours} SAAT JETON</Text> : null}</View>
              </View>
              <View style={styles.track}><View style={[styles.fill, { width: `${pct}%` as `${number}%` }, mission.completed && styles.fillDone]} /></View>
              <View style={styles.cardBottom}>
                <Text style={styles.progressText}>{progressLabel}</Text>
                {mission.claimed ? (
                  <View style={styles.claimedTag}><AppIcon name="verified" size={13} color={colors.success} /><Text style={styles.claimedText}>Alındı</Text></View>
                ) : (
                  <Pressable accessibilityLabel={`${mission.title} ödülünü al`} disabled={!ready || busy === mission.id} onPress={() => onClaim(mission.id)} style={[styles.claimBtn, ready && styles.claimBtnReady, (!ready || busy === mission.id) && styles.claimBtnDisabled]}>
                    <Text style={[styles.claimBtnText, !ready && styles.claimBtnTextDisabled]}>{ready ? 'ÖDÜLÜ TOPLA' : waiting ? 'Henüz başlamadı' : expired ? 'Süre doldu' : 'Devam ediyor'}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </ScreenSafeArea>
  );
}

function remainingTime(ms: number) {
  const minutes = Math.max(0, Math.ceil(ms / 60_000));
  const days = Math.floor(minutes / 1_440);
  const hours = Math.floor((minutes % 1_440) / 60);
  if (days > 0) return `${days}g ${hours}s`;
  const mins = minutes % 60;
  return hours > 0 ? `${hours}s ${mins}dk` : `${mins}dk`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.sm },
  hero: { padding: spacing.xl, borderRadius: radius.md, backgroundColor: colors.ink, marginBottom: spacing.sm },
  heroEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: colors.surface, fontSize: 16, fontWeight: '900', marginTop: 6 },
  difficultyBadge: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingHorizontal: spacing.sm, paddingVertical: 5, borderWidth: 1, borderColor: colors.primary },
  difficultyText: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  heroCount: { color: colors.primary, fontSize: 10, fontWeight: '900', marginTop: spacing.md },
  card: { padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  specialCard: { borderWidth: 2, borderColor: colors.primaryDark, backgroundColor: '#FFF9E2' },
  cardReady: { borderWidth: 2, borderColor: '#C88D08', backgroundColor: '#FFF4D2' },
  specialHead: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingBottom: spacing.sm, marginBottom: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#E7D58F' },
  specialLabel: { flex: 1, color: colors.primaryDark, fontSize: 8, fontWeight: '900', letterSpacing: 0.6 },
  specialTime: { color: colors.danger, fontSize: 8, fontWeight: '900', fontVariant: ['tabular-nums'] },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm },
  cardTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  cardDesc: { color: colors.muted, fontSize: 9, marginTop: 3 },
  reward: { alignItems: 'flex-end' },
  rewardCash: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  rewardXp: { color: colors.muted, fontSize: 8, fontWeight: '700', marginTop: 2 },
  tokenReward: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', marginTop: 3 },
  track: { height: 6, marginTop: spacing.md, backgroundColor: '#E4E8EA' },
  fill: { height: '100%', backgroundColor: colors.brandBlue },
  fillDone: { backgroundColor: colors.success },
  cardBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.sm },
  progressText: { color: colors.ink, fontSize: 9, fontWeight: '800' },
  claimBtn: { paddingHorizontal: spacing.md, height: 34, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  specialClaimBtn: { backgroundColor: colors.primaryDark },
  claimBtnReady: { backgroundColor: '#0C6A53' },
  claimBtnDisabled: { backgroundColor: colors.border },
  claimBtnText: { color: colors.surface, fontSize: 9, fontWeight: '900' },
  claimBtnTextDisabled: { color: colors.muted },
  claimedTag: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  claimedText: { color: colors.success, fontSize: 9, fontWeight: '900' },
});
