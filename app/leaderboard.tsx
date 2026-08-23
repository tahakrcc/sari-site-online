import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useLeaderboard } from '@/hooks/api';
import { BadgeChip } from '@/components/ui/BadgeChip';
import {
  WEEKLY_LEADERBOARD_REWARDS,
  weeklyRewardRangeLabel,
} from '@/shared/weeklyLeaderboard';

const SCORE_RULES = [
  { label: 'SATIŞ', value: '+100', detail: 'satış başına' },
  { label: 'KÂR', value: '+5', detail: '100.000 ₺ başına' },
  { label: 'HACİM', value: '+5', detail: '1.000.000 ₺ başına' },
  { label: 'XP', value: '+1', detail: '10 XP başına' },
];

const number = (value: number) => new Intl.NumberFormat('tr-TR').format(value);

function remainingLabel(endsAt: number, now: number) {
  const remaining = Math.max(0, endsAt - now);
  const days = Math.floor(remaining / 86_400_000);
  const hours = Math.floor((remaining % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return days > 0 ? `${days} gün ${hours} saat` : `${hours} saat ${minutes} dk`;
}

export default function LeaderboardScreen() {
  const router = useRouter();
  // `now` yalnızca geri sayım etiketini yerel olarak tazeler; sunucuya argüman
  // olarak gönderilmez (gönderilirse her dakika tüm istemcilerde cache-miss olur).
  const [now, setNow] = useState(() => Date.now());
  const data = useLeaderboard();

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);

  return (
    <View style={styles.screen}>
      <MarketHeader title="Haftalık Liderlik" compact onBack={() => router.back()} />
      {data === undefined ? (
        <View style={styles.center}><ScreenState kind="loading" title="Sıralama yükleniyor" description="Bu haftanın oyuncuları getiriliyor." /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.heroIcon}><AppIcon name="trophy" size={20} color={colors.primary} /></View>
              <View style={styles.heroCopy}>
                <Text style={styles.heroEyebrow}>HAFTA PAZARTESİ 00.00'DA YENİLENİR</Text>
                <Text style={styles.heroTitle}>{remainingLabel(data.endsAt, now)} kaldı</Text>
              </View>
            </View>
            <Text style={styles.heroHint}>Satış, pozitif kâr, işlem hacmi ve kazandığın XP tek puanda birleşir. En az 1 toplam puanı olan herkes genel sıralama ödülü alır.</Text>
            <View style={styles.meGrid}>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.myRankLabel ?? '—'}</Text><Text style={styles.meLabel}>SIRAN</Text></View>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.myStats?.points ?? 0}</Text><Text style={styles.meLabel}>PUANIN</Text></View>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.estimatedReward ? formatPrice(data.estimatedReward.cash) : '—'}</Text><Text style={styles.meLabel}>TAHMİNİ ÖDÜL</Text></View>
            </View>
            {data.myStats ? (
              <View style={styles.myBreakdown}>
                <Text style={styles.myBreakdownText}>{data.myStats.sales} satış</Text>
                <Text style={styles.myBreakdownText}>{formatPrice(data.myStats.profit)} kâr</Text>
                <Text style={styles.myBreakdownText}>{formatPrice(data.myStats.volume)} hacim</Text>
                <Text style={styles.myBreakdownText}>{number(data.myStats.xp)} XP</Text>
              </View>
            ) : null}
            {data.nextRewardTier ? <Text style={styles.nextTier}>İlk {data.nextRewardTier.targetRank} kademesine yaklaşık {data.nextRewardTier.pointsNeeded} puan kaldı · ödül {formatPrice(data.nextRewardTier.cash)}</Text> : null}
          </View>

          {data.previousWinners.length ? (
            <View style={styles.previousCard}>
              <Text style={styles.sectionEyebrow}>GEÇEN HAFTANIN İLK ÜÇÜ</Text>
              <View style={styles.winnerRow}>
                {data.previousWinners.map((winner) => (
                  <Pressable key={winner.playerId} onPress={() => router.push(`/player/${winner.playerId}`)} style={styles.winner}>
                    <Text style={styles.winnerRank}>{winner.rank}.</Text>
                    <Text style={styles.winnerName} numberOfLines={1}>{winner.displayName}</Text>
                    <BadgeChip badgeId={winner.badgeId} showLabel={false} size={10} />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.scoreCard}>
            <Text style={styles.sectionEyebrow}>TEK GENEL SIRALAMA</Text>
            <Text style={styles.scoreTitle}>Toplam puan nasıl oluşur?</Text>
            <View style={styles.scoreRules}>
              {SCORE_RULES.map((rule) => (
                <View key={rule.label} style={styles.scoreRule}>
                  <Text style={styles.scoreRuleLabel}>{rule.label}</Text>
                  <Text style={styles.scoreRuleValue}>{rule.value}</Text>
                  <Text style={styles.scoreRuleDetail}>{rule.detail}</Text>
                </View>
              ))}
            </View>
          </View>

          {data.entries.length === 0 ? (
            <View style={styles.empty}><ScreenState kind="empty" icon="rare" title="Bu hafta henüz puan yok" description="İlk puanı kazanan oyuncular burada görünecek." /></View>
          ) : (
            <View style={styles.list}>
              {data.entries.map((entry) => (
                <Pressable
                  key={entry.id}
                  accessibilityLabel={`${entry.displayName} profilini aç`}
                  onPress={() => router.push(`/player/${entry.id}`)}
                  style={({ pressed }) => [styles.row, entry.isMe && styles.rowMe, pressed && styles.rowPressed]}
                >
                  <Text style={[styles.rank, entry.rank <= 3 && styles.rankTop]}>{entry.rank}</Text>
                  <PlayerAvatar style={entry.avatarStyle} frame={entry.profileFrame} size={38} />
                  <View style={styles.copy}>
                    <View style={styles.nameRow}>
                      <Text style={styles.name} numberOfLines={1}>{entry.displayName}{entry.isMe ? ' (sen)' : ''}</Text>
                      <BadgeChip badgeId={entry.equippedBadgeId} size={9} />
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>Sv {entry.level} · {entry.galleryName ?? entry.city}</Text>
                    <Text style={styles.entryBreakdown} numberOfLines={1}>{entry.sales} satış · {formatPrice(entry.profit)} kâr · {formatPrice(entry.volume)} hacim · {number(entry.xp)} XP</Text>
                  </View>
                  <View style={styles.pointsBox}><Text style={styles.pointsValue}>{number(entry.points)}</Text><Text style={styles.pointsLabel}>PUAN</Text></View>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.rewardCard}>
            <Text style={styles.sectionTitle}>Genel sıralama ödülleri</Text>
            <Text style={styles.sectionHint}>Yalnızca toplam puan sırası ödüllendirilir. Ayrı kâr, hacim, satış veya XP ödülü yoktur; ödüller hafta kapanınca otomatik eklenir.</Text>
            {WEEKLY_LEADERBOARD_REWARDS.map((reward) => (
              <View key={reward.minRank} style={styles.rewardRow}>
                <Text style={styles.rewardRank}>{weeklyRewardRangeLabel(reward)}</Text>
                <Text style={styles.rewardCash}>{formatPrice(reward.cash)}</Text>
                <Text style={styles.rewardXp}>+{reward.xp} XP</Text>
                {reward.badgeId ? <BadgeChip badgeId={reward.badgeId} showLabel={false} size={10} /> : <View style={styles.badgeSpace} />}
              </View>
            ))}
            <Text style={styles.scoreHint}>Kâr ve hacim puanı suistimali önlemek için haftalık sırasıyla 200 ve 100 puanla; XP katkısı 200 puanla sınırlıdır. Satış puanında haftalık üst sınır yoktur.</Text>
          </View>

          {data.history.length ? (
            <View style={styles.historyCard}>
              <Text style={styles.sectionTitle}>Ödül geçmişim</Text>
              {data.history.map((item) => (
                <View key={item.weekKey} style={styles.historyRow}>
                  <Text style={styles.historyRank}>#{item.rank}</Text>
                  <View style={styles.historyCopy}><Text style={styles.historyTitle}>{item.points} puan</Text><Text style={styles.historyMeta}>{formatPrice(item.cash)} · +{item.xp} XP</Text></View>
                  <BadgeChip badgeId={item.badgeId} showLabel={false} size={10} />
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  content: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xxxl },
  hero: { padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.ink },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center', borderRadius: 21, backgroundColor: '#2D2D2D' },
  heroCopy: { flex: 1 },
  heroEyebrow: { color: colors.primary, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  heroTitle: { marginTop: 3, color: colors.surface, fontSize: 18, fontWeight: '900' },
  heroHint: { marginTop: spacing.md, color: '#CBD4DA', fontSize: 9, lineHeight: 14 },
  meGrid: { flexDirection: 'row', marginTop: spacing.lg, borderTopWidth: 1, borderTopColor: '#3A3A3A' },
  meStat: { flex: 1, alignItems: 'center', paddingTop: spacing.md },
  meValue: { color: colors.primary, fontSize: 13, fontWeight: '900' },
  meLabel: { marginTop: 3, color: '#AAB2B7', fontSize: 6, fontWeight: '800' },
  myBreakdown: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: spacing.sm, marginTop: spacing.md },
  myBreakdownText: { color: '#D7E3E9', fontSize: 7, fontWeight: '700' },
  nextTier: { marginTop: spacing.md, color: '#D7E3E9', fontSize: 8, textAlign: 'center' },
  previousCard: { padding: spacing.md, borderWidth: 1, borderColor: '#E4C766', backgroundColor: '#FFF9E2' },
  sectionEyebrow: { color: '#9A6E00', fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  winnerRow: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.sm },
  winner: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 4, padding: spacing.sm, backgroundColor: colors.surface },
  winnerRank: { color: '#9A6E00', fontSize: 10, fontWeight: '900' },
  winnerName: { flex: 1, color: colors.ink, fontSize: 8, fontWeight: '800' },
  scoreCard: { padding: spacing.lg, borderWidth: 1, borderColor: '#E4C766', backgroundColor: '#FFF9E2' },
  scoreTitle: { marginTop: 4, color: colors.ink, fontSize: 13, fontWeight: '900' },
  scoreRules: { flexDirection: 'row', gap: 4, marginTop: spacing.md },
  scoreRule: { flex: 1, minWidth: 0, paddingVertical: spacing.sm, paddingHorizontal: 4, alignItems: 'center', backgroundColor: colors.surface },
  scoreRuleLabel: { color: colors.muted, fontSize: 6, fontWeight: '900' },
  scoreRuleValue: { marginTop: 3, color: colors.brandBlue, fontSize: 13, fontWeight: '900' },
  scoreRuleDetail: { marginTop: 2, color: colors.muted, fontSize: 5, lineHeight: 8, textAlign: 'center' },
  empty: { minHeight: 180, alignItems: 'center', justifyContent: 'center' },
  list: { gap: spacing.sm },
  row: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  rowMe: { borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  rowPressed: { opacity: 0.7 },
  rank: { width: 26, textAlign: 'center', color: colors.muted, fontSize: 13, fontWeight: '900' },
  rankTop: { color: '#9A6E00' },
  copy: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  name: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  meta: { color: colors.muted, fontSize: 7, marginTop: 3 },
  entryBreakdown: { color: colors.subtle, fontSize: 6, marginTop: 3 },
  pointsBox: { minWidth: 48, alignItems: 'flex-end' },
  pointsValue: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  pointsLabel: { marginTop: 2, color: colors.muted, fontSize: 5, fontWeight: '900' },
  rewardCard: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  sectionHint: { marginTop: 3, marginBottom: spacing.sm, color: colors.muted, fontSize: 8, lineHeight: 12 },
  rewardRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', borderTopWidth: 1, borderTopColor: colors.border },
  rewardRank: { width: 48, color: colors.ink, fontSize: 9, fontWeight: '900' },
  rewardCash: { flex: 1, color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  rewardXp: { width: 62, color: colors.success, fontSize: 8, fontWeight: '800' },
  badgeSpace: { width: 25 },
  scoreHint: { marginTop: spacing.md, paddingTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, color: colors.muted, fontSize: 8, lineHeight: 13 },
  historyCard: { padding: spacing.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  historyRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  historyRank: { width: 32, color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  historyCopy: { flex: 1 },
  historyTitle: { color: colors.ink, fontSize: 9, fontWeight: '800' },
  historyMeta: { marginTop: 2, color: colors.muted, fontSize: 8 },
});
