import { useScreenNow } from '@/hooks/useScreenNow';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { usePlayerStore } from '@/store/player';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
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
import { LeagueEmblem } from '@/components/ui/LeagueEmblem';
import {
  WEEKLY_LEAGUES,
  WEEKLY_LEAGUE_ORDER,
  weeklyRewardRangeLabel,
} from '@/shared/weeklyLeaderboard';

const SCORE_RULES = [
  { label: 'SATIŞ', value: '+100', detail: 'satış başına' },
  { label: 'ALIŞ', value: '+40', detail: 'alış başına' },
  { label: 'KÂR', value: '+5', detail: '100.000 ₺ başına' },
  { label: 'HACİM', value: '+5', detail: '1.000.000 ₺ başına' },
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
  const router = useSafeRouter();
  const hasGallery = usePlayerStore(state => !!state.player.gallery);
  // `now` yalnızca geri sayım etiketini yerel olarak tazeler; sunucuya argüman
  // olarak gönderilmez (gönderilirse her dakika tüm istemcilerde cache-miss olur).
  const now = useScreenNow(60_000);
  const [leaguesOpen, setLeaguesOpen] = useState(false);
  const data = useLeaderboard();


  if (hasGallery) return <ScreenSafeArea style={styles.screen}><MarketHeader title="Haftalık Liderlik" compact onBack={() => router.back()} /><View style={styles.center}><ScreenState kind="empty" title="Bireysel oyunculara özel" description="Galeri sahibi hesaplar haftalık liderlik sıralamasına ve ödüllerine katılamaz." /></View></ScreenSafeArea>;

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Haftalık Liderlik" compact onBack={() => router.back()} />
      {data === undefined ? (
        <View style={styles.center}><ScreenState kind="loading" title="Sıralama yükleniyor" description="Bu haftanın oyuncuları getiriliyor." /></View>
      ) : (
        <>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View style={styles.heroIcon}><AppIcon name="trophy" size={20} color={colors.primary} /></View>
              <View style={styles.heroCopy}>
                <Text style={styles.heroEyebrow}>{data.leagueLabel.toLocaleUpperCase('tr-TR')} LİGİ · GRUP {data.group ?? '—'}</Text>
                <Text style={styles.heroTitle}>{remainingLabel(data.endsAt, now)} kaldı</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Tüm ligleri gör"
                onPress={() => setLeaguesOpen(true)}
                style={styles.leaguesButton}
              >
                <LeagueEmblem league={data.league} size={24} />
                <Text style={styles.leaguesButtonText}>Tüm Ligler</Text>
              </Pressable>
            </View>
            <Text style={styles.heroHint}>Her grup en fazla 30 oyuncudan oluşur ve pazartesi 00.00'da kapanır. İlk 5 üst lige çıkar, son 5 alt lige iner. 10 kişiden küçük grupta yalnızca lider yükselir.</Text>
            <View style={styles.meGrid}>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.myRankLabel ?? '—'}</Text><Text style={styles.meLabel}>SIRAN</Text></View>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.myStats?.points ?? 0}</Text><Text style={styles.meLabel}>PUANIN</Text></View>
              <View style={styles.meStat}><Text style={styles.meValue}>{data.estimatedReward ? formatPrice(data.estimatedReward.cash) : '—'}</Text><Text style={styles.meLabel}>TAHMİNİ ÖDÜL</Text></View>
            </View>
            {data.myStats ? (
              <View style={styles.myBreakdown}>
                <Text style={styles.myBreakdownText}>{data.myStats.sales} satış</Text>
                <Text style={styles.myBreakdownText}>{data.myStats.buys} alış</Text>
                <Text style={styles.myBreakdownText}>{formatPrice(data.myStats.profit)} kâr</Text>
                <Text style={styles.myBreakdownText}>{formatPrice(data.myStats.volume)} hacim</Text>
              </View>
            ) : null}
            {data.movement && data.nextLeagueLabel ? (
              <Text style={styles.movement}>
                {data.movement === 'promote'
                  ? `Bu sırayla ${data.nextLeagueLabel} ligine yükselirsin.`
                  : data.movement === 'demote'
                    ? `Bu sırayla ${data.nextLeagueLabel} ligine düşersin.`
                    : `${data.leagueLabel} liginde kalırsın.`}
              </Text>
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
                    <BadgeChip badgeId={winner.badgeId} showLabel={false} size={16} />
                  </Pressable>
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.scoreCard}>
            <Text style={styles.sectionEyebrow}>LİG PUANI</Text>
            <Text style={styles.scoreTitle}>Grup sırası nasıl oluşur?</Text>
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
                      <BadgeChip badgeId={entry.equippedBadgeId} size={14} />
                    </View>
                    <Text style={styles.meta} numberOfLines={1}>Sv {entry.level} · {entry.galleryName ?? entry.city}</Text>
                    <Text style={styles.entryBreakdown} numberOfLines={1}>{entry.sales} satış · {entry.buys} alış · {formatPrice(entry.profit)} kâr · {formatPrice(entry.volume)} hacim</Text>
                  </View>
                  <View style={styles.pointsBox}><Text style={styles.pointsValue}>{number(entry.points)}</Text><Text style={styles.pointsLabel}>PUAN</Text></View>
                </Pressable>
              ))}
            </View>
          )}

          <View style={styles.rewardCard}>
            <Text style={styles.sectionTitle}>{data.leagueLabel} ligi ödülleri</Text>
            <Text style={styles.sectionHint}>İlk 3 para ve XP, 4–10. sıralar küçük XP ödülü alır. Ödüller hafta kapanınca otomatik eklenir.</Text>
            {WEEKLY_LEAGUES[data.league].rewards.map((reward) => (
              <View key={reward.minRank} style={styles.rewardRow}>
                <Text style={styles.rewardRank}>{weeklyRewardRangeLabel(reward)}</Text>
                <Text style={styles.rewardCash}>{formatPrice(reward.cash)}</Text>
                <Text style={styles.rewardXp}>+{reward.xp} XP</Text>
                {reward.badgeId ? <BadgeChip badgeId={reward.badgeId} showLabel={false} size={16} /> : <View style={styles.badgeSpace} />}
              </View>
            ))}
            <Text style={styles.scoreHint}>Kâr puanı haftalık 250, hacim puanı 150 ile sınırlıdır. Günlük ödüller, görev XP'si ve diğer XP kazançları lig puanını yükseltmez.</Text>
          </View>

          {data.history.length ? (
            <View style={styles.historyCard}>
              <Text style={styles.sectionTitle}>Ödül geçmişim</Text>
              {data.history.map((item) => (
                <View key={item.weekKey} style={styles.historyRow}>
                  <Text style={styles.historyRank}>#{item.rank}</Text>
                  <View style={styles.historyCopy}><Text style={styles.historyTitle}>{item.points} puan</Text><Text style={styles.historyMeta}>{formatPrice(item.cash)} · +{item.xp} XP</Text></View>
                  <BadgeChip badgeId={item.badgeId} showLabel={false} size={16} />
                </View>
              ))}
            </View>
          ) : null}
        </ScrollView>

        <Modal visible={leaguesOpen} transparent animationType="fade" onRequestClose={() => setLeaguesOpen(false)}>
          <ModalScrollArea style={styles.modalBackdrop}><Pressable accessibilityLabel="Ligleri kapat" style={StyleSheet.absoluteFill} onPress={() => setLeaguesOpen(false)} />
            <Pressable style={styles.modalCard} onPress={(event) => event.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Ligler</Text>
                <Pressable accessibilityLabel="Kapat" onPress={() => setLeaguesOpen(false)} hitSlop={8}>
                  <AppIcon name="close" size={18} color={colors.muted} />
                </Pressable>
              </View>
              {WEEKLY_LEAGUE_ORDER.map((league) => {
                const isCurrent = league === data.league;
                return (
                  <View key={league} style={[styles.leagueRow, isCurrent && styles.leagueRowCurrent]}>
                    <LeagueEmblem league={league} size={34} />
                    <Text style={styles.leagueName}>{WEEKLY_LEAGUES[league].label}</Text>
                    {isCurrent ? <Text style={styles.leagueCurrentTag}>Senin ligin</Text> : null}
                  </View>
                );
              })}
            </Pressable>
          </ModalScrollArea>
        </Modal>
        </>
      )}
    </ScreenSafeArea>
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
  movement: { marginTop: spacing.md, color: colors.primary, fontSize: 8, fontWeight: '800', textAlign: 'center' },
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
  leaguesButton: { alignItems: 'center', gap: 3, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm, borderRadius: radius.sm, backgroundColor: '#2D2D2D' },
  leaguesButtonText: { color: colors.primary, fontSize: 7, fontWeight: '900', letterSpacing: 0.3 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.55)', alignItems: 'center', justifyContent: 'center', padding: spacing.xl },
  modalCard: { width: '100%', maxWidth: 360, padding: spacing.lg, borderRadius: radius.md, backgroundColor: colors.surface, gap: spacing.sm },
  modalHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: spacing.sm },
  modalTitle: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  leagueRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border },
  leagueRowCurrent: { borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  leagueName: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '900' },
  leagueCurrentTag: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' },
});
