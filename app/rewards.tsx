import { useRouter } from 'expo-router';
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

export default function RewardsScreen() {
  const router = useRouter();
  const data = useDailyReward();
  const claim = useClaimDailyReward();
  const weekly = useWeeklyMissions();
  const [busy, setBusy] = useState(false);
  // Haftalık görevlerde alınmayı bekleyen ödül sayısı (tamamlanmış ama alınmamış).
  const claimableMissions = weekly && weekly !== null ? weekly.missions.filter((m) => m.completed && !m.claimed).length : 0;

  if (data === undefined) {
    return <View style={styles.screen}><MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="loading" title="Ödül takvimi yükleniyor" description="Günlük giriş ödülleri getiriliyor." /></View></View>;
  }
  if (data === null) {
    return <View style={styles.screen}><MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} /><View style={styles.loading}><ScreenState kind="empty" icon="lock" title="Önce profilini oluştur" description="Günlük ödüller için oyuncu profilin gerekli." /></View></View>;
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
      Alert.alert('Ödül alınamadı', error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Ödül Merkezi" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <Text style={styles.heroEyebrow}>HAFTALIK ÖDÜL TAKVİMİ</Text>
          <Text style={styles.heroTitle}>Her gün giriş yap, ödülünü al</Text>
          <Text style={styles.heroHint}>Ardışık günlerde giriş yaparsan ödüller büyür. Bir günü kaçırırsan takvim 1. güne döner. 7. günde büyük ödül seni bekliyor.</Text>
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  hero: { padding: spacing.xl, borderRadius: radius.md, backgroundColor: colors.brandBlue },
  heroEyebrow: { color: colors.primary, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  heroTitle: { color: colors.surface, fontSize: 16, fontWeight: '900', marginTop: 6 },
  heroHint: { color: '#D7E3E9', fontSize: 9, lineHeight: 14, marginTop: spacing.sm },
  streakPill: { alignSelf: 'flex-start', marginTop: spacing.md, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 12, backgroundColor: '#0000002e' },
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
