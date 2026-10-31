import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { Redirect } from 'expo-router';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Switch, View } from 'react-native';

import { api } from '@/convex/_generated/api';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { AppIcon } from '@/components/ui/AppIcon';
import { Duel3DComparison } from '@/components/duel/Duel3DComparison';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing, radius } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useScreenActive } from '@/hooks/useScreenActive';
import { useScreenNow } from '@/hooks/useScreenNow';
import { dailyDuelFeedIndex } from '@/lib/dailyDuelFeed';
import { errorMessage } from '@/lib/errors';
import { useSafeRouter } from '@/lib/navigation';
import { DAILY_DUEL_MIN_LEVEL, dailyDuelQueryTime } from '@/shared/dailyDuels';
import { usePlayerStore } from '@/store/player';

type Vehicle = {
  gameId: string; brand: string; model: string; trim: string; year: number;
  mileage: number; marketValue: number; category: string; photoUrls?: string[];
};

function remainingLabel(milliseconds: number) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return hours > 0 ? `${hours} sa ${minutes} dk` : `${minutes} dk`;
}

function VehicleFace({ vehicle, voteCount = 0, onVote, disabled, voted, selected }: { vehicle: Vehicle; side: 'a' | 'b'; voteCount?: number; onVote?: () => void; disabled?: boolean; voted?: boolean; selected?: boolean }) {
  return (
    <View style={styles.vehicleFace}>
      <Text numberOfLines={1} style={styles.brand}>{vehicle.brand}</Text>
      <Text numberOfLines={2} style={styles.model}>{vehicle.model} {vehicle.trim}</Text>
      <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.mileage.toLocaleString('tr-TR')} km</Text>
      <Text style={styles.value}>{formatPrice(vehicle.marketValue)}</Text>
      <View style={styles.voteCountPill}><Text style={styles.voteCountText}>{voteCount.toLocaleString('tr-TR')} OY</Text></View>
      {onVote ? (
        <Pressable accessibilityRole="button" accessibilityLabel={selected ? `${vehicle.brand} ${vehicle.model} aracına oy verildi` : `${vehicle.brand} ${vehicle.model} aracına oy ver`} disabled={disabled || voted} onPress={onVote} style={({ pressed }) => [styles.voteButton, selected && styles.voteButtonSelected, pressed && styles.pressed, (disabled || voted) && !selected && styles.disabled]}>
          <Text style={styles.voteButtonText}>{selected ? '✓ Oy verildi' : 'Oy ver'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export default function DailyDuelScreen() {
  const level = usePlayerStore((state) => state.player.level);
  if (level < DAILY_DUEL_MIN_LEVEL) return <Redirect href="/" />;
  return <EligibleDailyDuel />;
}

function EligibleDailyDuel() {
  const router = useSafeRouter();
  const active = useScreenActive();
  const now = useScreenNow(30_000, active);
  // Convex updates the dashboard reactively when votes or matches change.
  // Change its query key only when the daily phase changes; the countdown
  // below only needs a periodic refresh because it displays minutes.
  const queryNow = dailyDuelQueryTime(now);
  const dashboard = useQuery(api.dailyDuels.dashboard, active ? { now: queryNow, includeFeed: false } : 'skip');
  const ensureEntry = useMutation(api.dailyDuels.ensureDailyEntry);
  const setParticipation = useMutation(api.dailyDuels.setParticipation);
  const castVote = useMutation(api.dailyDuels.vote);
  const [busyMatch, setBusyMatch] = useState<string | null>(null);
  const [participationBusy, setParticipationBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [feedMode, setFeedMode] = useState<'unvoted' | 'voted'>('unvoted');
  const [feedSelection, setFeedSelection] = useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  const pagedFeed = usePaginatedQuery(api.dailyDuels.feedPaged, active ? { now: queryNow, mode: feedMode } : 'skip', { initialNumItems: 20 });
  const feed = pagedFeed.results;
  const feedIndex = dailyDuelFeedIndex(feed.map(match => match.id), feedSelection.id, feedSelection.index);
  const setFeedIndex = (index: number) => setFeedSelection({ id: feed[index]?.id ?? null, index });
  const changeFeedMode = (mode: 'unvoted' | 'voted') => {
    setFeedMode(mode);
    setFeedSelection({ id: null, index: 0 });
  };

  const selected = useMemo(() => dashboard?.vehicles.find((vehicle) => vehicle.gameId === dashboard.selectedVehicleGameId), [dashboard]);

  const vote = async (matchId: string, displayedChoice: 'a' | 'b') => {
    setBusyMatch(matchId); setMessage('');
    try {
      const result = await castVote({ matchId: matchId as never, displayedChoice });
      setMessage(result.rewardStatus === 'awarded'
        ? `Oyun sayıldı. 2.000 ₺ ve 3 XP kazandın; ${result.paidVotesRemaining} ödüllü oyun kaldı.`
        : result.rewardStatus === 'admin'
          ? `Oyun sayıldı. Yönetici hesabında bakiye ödülü uygulanmaz; ${result.paidVotesRemaining} hakkın kaldı.`
          : 'Oyun sayıldı. Günlük ödül sınırın dolduğu için bu oy ödülsüzdü.');
    } catch (reason) {
      setMessage(errorMessage(reason, 'Oy kullanılamadı.'));
    } finally { setBusyMatch(null); }
  };

  useEffect(() => {
    if (!active) return;
    let alive = true;
    void ensureEntry({}).catch(reason => { if (alive) setMessage(errorMessage(reason, 'Katılım hazırlanamadı.')); });
    return () => { alive = false; };
  }, [active, ensureEntry, dashboard?.dayKey]);
  useEffect(() => {
    if (!active || pagedFeed.status !== 'CanLoadMore' || (feed.length > 0 && feedIndex < feed.length - 2)) return;
    // Filtered pages may be empty. Keep fetching until a match is available,
    // then fetch the rest only as the player approaches the end.
    pagedFeed.loadMore(20);
  }, [active, pagedFeed.status, pagedFeed.loadMore, feed.length, feedIndex]);
  const toggleParticipation = async () => {
    setParticipationBusy(true);
    try { await setParticipation({ enabled: !dashboard?.automaticParticipation }); }
    catch (reason) { setMessage(errorMessage(reason, 'Katılım tercihi kaydedilemedi.')); }
    finally { setParticipationBusy(false); }
  };
  const phaseCopy = !dashboard ? '' : dashboard.phase === 'selection' || dashboard.phase === 'locked'
    ? `Eşleşmeye ${remainingLabel(dashboard.matchesAt - now)}`
    : dashboard.phase === 'voting'
      ? `Oylama kapanmasına ${remainingLabel(dashboard.closesAt - now)}`
      : 'Bugünkü oylama tamamlandı';
  const activeFeedMatch = feed[feedIndex];
  const hasMoreFeed = pagedFeed.status === 'CanLoadMore' || pagedFeed.status === 'LoadingMore';
  const nextFeedMatch = feedIndex + 1 < feed.length ? feed[feedIndex + 1] : hasMoreFeed ? undefined : feed[0];
  useEffect(() => {
    if (activeFeedMatch) setFeedSelection(current => current.id === activeFeedMatch.id && current.index === feedIndex
      ? current : { id: activeFeedMatch.id, index: feedIndex });
  }, [activeFeedMatch?.id, feedIndex]);

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Günlük Düello" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.hero}>
          <View style={styles.rewardPanel}><View style={styles.heroCopy}><Text style={styles.rewardCopy}>Ödüllü oy başına</Text><Text style={styles.statValue}>2.000 ₺ <Text style={styles.xp}>+ 3 XP</Text></Text></View><View style={styles.heroScore}><Text style={styles.remainingVotes}>{dashboard ? dashboard.paidVotesRemaining : '—'} / 5</Text><Text style={styles.statLabel}>ödüllü oy kaldı</Text></View></View>
          <View style={styles.progressRow}>{Array.from({ length: 5 }, (_, index) => <View key={index} style={[styles.progressSegment, index < (dashboard?.paidVotesUsed ?? 0) && styles.progressComplete]} />)}</View>
          <Text style={styles.phaseText}>{dashboard ? phaseCopy : 'Düellolar yükleniyor…'}</Text>
        </View>

        {message ? <View style={styles.message}><Text style={styles.messageText}>{message}</Text></View> : null}
        {dashboard === undefined ? <ActivityIndicator color={colors.brandBlue} style={styles.loading} /> : null}

        {dashboard ? <View style={styles.myEntryCard}>
          <View style={styles.myEntryHeader}>
            <View style={styles.myEntryHeading}><Text style={styles.myEntryEyebrow}>BUGÜNKÜ DÜELLO</Text><Text style={styles.myEntryTitle}>Benim katılımım</Text></View>
            <View style={[styles.statusPill, dashboard.automaticParticipation && styles.statusPillActive]}><Text style={[styles.statusPillText, dashboard.automaticParticipation && styles.statusPillTextActive]}>{dashboard.automaticParticipation ? 'AKTİF' : 'KAPALI'}</Text></View>
          </View>
          {selected ? <View style={styles.myVehicleRow}>
            <VehiclePhoto compact photoUrls={selected.photoUrls} label={selected.model} resizeMode="contain" style={styles.myVehiclePhoto} />
            <View style={styles.myVehicleCopy}>
              <Text style={styles.myVehicleLabel}>BENİM ARACIM</Text>
              <Text numberOfLines={1} style={styles.myVehicleTitle}>{selected.brand} {selected.model}</Text>
              <Text style={styles.myVehicleMeta}>{selected.year} · {selected.mileage.toLocaleString('tr-TR')} km</Text>
            </View>
          </View> : <Text style={styles.myEntryHint}>{dashboard.automaticParticipation ? 'Garajındaki uygun araç bugün otomatik seçilecek.' : 'Katılım kapalı olsa da diğer düellolarda oy verebilirsin.'}</Text>}
          {dashboard.waiting ? <Text style={styles.matchStatus}>Rakip bekleniyor · Eşleşince burada görünecek</Text> : null}
          <View style={styles.myEntrySwitchRow}><View style={styles.noticeCopy}><Text style={styles.noticeTitle}>Otomatik katılım</Text><Text style={styles.noticeText}>Her gün garajından rastgele araç seçilir.</Text></View><Switch accessibilityLabel="Otomatik düello katılımı" disabled={participationBusy} value={dashboard.automaticParticipation} onValueChange={toggleParticipation} trackColor={{ false: '#CBD0D8', true: colors.primary }} thumbColor={colors.ink} /></View>
        </View> : null}

        {dashboard?.ownMatch ? <><View style={styles.sectionRow}><Text style={styles.sectionTitle}>Benim eşleşmem</Text></View><View style={styles.matchCard}>
          <Duel3DComparison left={dashboard.ownMatch.vehicleA} right={dashboard.ownMatch.vehicleB} deferred />
          <View style={styles.faces}><VehicleFace vehicle={dashboard.ownMatch.vehicleA} side="a" voteCount={dashboard.ownMatch.voteCountA} /><VehicleFace vehicle={dashboard.ownMatch.vehicleB} side="b" voteCount={dashboard.ownMatch.voteCountB} /></View>
        </View></> : null}

        <View style={styles.sectionRow}><View><Text style={styles.sectionTitle}>Karşılaşmalar</Text><Text style={styles.sectionSubtitle}>Diğer araçları karşılaştır, favorine oy ver.</Text></View></View>

        <View style={styles.tabs}>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: feedMode === 'unvoted' }} onPress={() => changeFeedMode('unvoted')} style={[styles.tab, feedMode === 'unvoted' && styles.tabActive]}><Text style={[styles.tabText, feedMode === 'unvoted' && styles.tabTextActive]}>Oy ver</Text></Pressable>
          <Pressable accessibilityRole="button" accessibilityState={{ selected: feedMode === 'voted' }} onPress={() => changeFeedMode('voted')} style={[styles.tab, feedMode === 'voted' && styles.tabActive]}><Text style={[styles.tabText, feedMode === 'voted' && styles.tabTextActive]}>Oy verdiklerim</Text></Pressable>
        </View>
        {pagedFeed.status === 'LoadingFirstPage' ? <ActivityIndicator color={colors.brandBlue} /> : null}
        {activeFeedMatch ? (
          <View key={activeFeedMatch.id} style={styles.matchCard}>
            <Duel3DComparison left={activeFeedMatch.vehicleA} right={activeFeedMatch.vehicleB}
              next={nextFeedMatch ? { left: nextFeedMatch.vehicleA, right: nextFeedMatch.vehicleB } : undefined} />
            <View style={styles.faces}>
              <VehicleFace vehicle={activeFeedMatch.vehicleA} side="a" voteCount={activeFeedMatch.voteCountA} voted={!!activeFeedMatch.myChoice} selected={activeFeedMatch.myChoice === 'a'} disabled={busyMatch !== null || activeFeedMatch.status !== 'open' || activeFeedMatch.closesAt <= now} onVote={() => vote(activeFeedMatch.id, 'a')} />
              <VehicleFace vehicle={activeFeedMatch.vehicleB} side="b" voteCount={activeFeedMatch.voteCountB} voted={!!activeFeedMatch.myChoice} selected={activeFeedMatch.myChoice === 'b'} disabled={busyMatch !== null || activeFeedMatch.status !== 'open' || activeFeedMatch.closesAt <= now} onVote={() => vote(activeFeedMatch.id, 'b')} />
            </View>
            {dashboard && feed.length > 1 ? <View style={styles.feedNavigation}>
              <Pressable accessibilityRole="button" accessibilityLabel="Önceki eşleşme" onPress={() => setFeedIndex((feedIndex - 1 + feed.length) % feed.length)} style={({ pressed }) => [styles.feedNavButton, pressed && styles.pressed]}><AppIcon name="left" size={14} color={colors.brandBlue} /><Text style={styles.feedNavText}>Önceki</Text></Pressable>
              <Text style={styles.feedNavText}>{feedIndex + 1} / {feed.length} yüklendi{hasMoreFeed ? ' · daha var' : ''}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Sonraki eşleşme" disabled={!nextFeedMatch} onPress={() => setFeedIndex((feedIndex + 1) % feed.length)} style={({ pressed }) => [styles.feedNavButton, !nextFeedMatch && styles.disabled, pressed && styles.pressed]}><Text style={styles.feedNavText}>Sonraki</Text><AppIcon name="right" size={14} color={colors.brandBlue} /></Pressable>
            </View> : null}
          </View>
        ) : dashboard && pagedFeed.status !== 'LoadingFirstPage' ? <View style={styles.emptyCard}><View style={styles.emptyIcon}><AppIcon name="duel" size={20} color={colors.brandBlue} /></View><View style={styles.emptyCopy}><Text style={styles.emptyTitle}>{pagedFeed.status === 'CanLoadMore' ? 'Daha fazla eşleşme var' : feedMode === 'voted' ? 'Henüz oy vermedin' : 'Yeni rakipler bekleniyor'}</Text><Text style={styles.emptyText}>{pagedFeed.status === 'CanLoadMore' ? 'Sıradaki araçlar hazırlanıyor.' : feedMode === 'voted' ? 'Oy verdiğin karşılaşmalar burada görünecek.' : 'Eşleşmeler hazır olduğunda burada görünecek.'}</Text>{feedMode === 'voted' ? <Pressable accessibilityRole="button" onPress={() => changeFeedMode('unvoted')} style={styles.emptyAction}><Text style={styles.feedNavText}>Düellolara göz at</Text></Pressable> : null}</View></View> : null}

        {hasMoreFeed ? (
          <View style={styles.feedNavigation}>
            <Text style={styles.feedNavText}>{pagedFeed.status === 'LoadingMore' ? 'Diğer düellolar yükleniyor…' : 'Daha fazla düello var'}</Text>
          </View>
        ) : null}

        {dashboard?.history.length ? <><View style={styles.sectionRow}><Text style={styles.sectionTitle}>Geçmiş sonuçlarım</Text></View>{dashboard.history.map((match) => {
          const label = match.outcome === 'won' ? 'Kazandın' : match.outcome === 'lost' ? 'Rakibin kazandı' : match.outcome === 'tie' ? 'Berabere' : 'Katılım';
          return <View key={match.id} style={styles.historyRow}><View style={styles.noticeCopy}><Text style={styles.historyTitle}>{match.vehicleA.brand} {match.vehicleA.model}{'\n'}{match.vehicleB.brand} {match.vehicleB.model}</Text><Text style={styles.historyDate}>{match.dayKey.split('-').reverse().join('.')}</Text></View><View style={styles.historyResult}><Text style={styles.historyScore}>{match.voteCountA}-{match.voteCountB}</Text><Text style={styles.historyOutcome}>{label}</Text></View></View>;
        })}</> : null}
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  eyebrow: { color: colors.primary, fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  heroDescription: { color: '#D4D8DF', fontSize: 12, lineHeight: 19, marginTop: 12 },
  rewardPanel: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 },
  xp: { color: colors.muted, fontSize: 14 },
  remainingVotes: { color: colors.ink, fontSize: 24, fontWeight: '900' },
  progressRow: { flexDirection: 'row', gap: 6, marginTop: 16 },
  progressSegment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: colors.border },
  progressComplete: { backgroundColor: colors.primary },
  phaseText: { color: colors.muted, fontSize: 12, marginTop: 12 },
  tabs: { flexDirection: 'row', padding: 4, gap: 4, backgroundColor: colors.surface, borderRadius: radius.sm, marginBottom: 12 },
  tab: { flex: 1, minHeight: 46, padding: 8, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm },
  tabActive: { backgroundColor: colors.brandBlue },
  tabText: { color: colors.muted, fontSize: 13, fontWeight: '800' },
  tabTextActive: { color: colors.surface },
  emptyCard: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 16, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyIcon: { width: 38, height: 38, borderRadius: radius.sm, backgroundColor: '#EDF3F8', alignItems: 'center', justifyContent: 'center' },
  emptyCopy: { flex: 1, minWidth: 0 },
  emptyTitle: { fontSize: 14, fontWeight: '900', color: colors.ink },
  emptyText: { fontSize: 12, lineHeight: 18, color: colors.muted, marginTop: 4 },
  emptyAction: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', marginTop: 4 },
  participationControl: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: radius.sm, backgroundColor: colors.surface },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, paddingBottom: 32, width: '100%', maxWidth: 680, alignSelf: 'center' },
  hero: { padding: 16, backgroundColor: colors.surface, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, borderLeftWidth: 4, borderLeftColor: colors.primary },
  heroIcon: { width: 44, height: 44, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: '#343B45' },
  heroCopy: { flex: 1, minWidth: 130 },
  heroCompactTitle: { color: colors.surface, fontSize: 20, lineHeight: 26, fontWeight: '900', marginTop: 4 },
  heroScore: { minWidth: 42, alignItems: 'flex-end' },
  statLabel: { color: colors.muted, fontSize: 12, fontWeight: '800', marginTop: 4 },
  statValue: { color: colors.brandBlue, fontSize: 23, fontWeight: '900', marginTop: 4 },
  rewardCopy: { color: colors.muted, fontSize: 12 },
  message: { padding: spacing.sm, borderWidth: 1, borderColor: '#B7D4E2', backgroundColor: '#EAF6FC', marginTop: spacing.md },
  messageText: { color: colors.brandBlueDark, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  loading: { margin: 40 },
  sectionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center', justifyContent: 'space-between', marginTop: 24, marginBottom: 12 },
  sectionTitle: { color: colors.ink, fontSize: 17, fontWeight: '900' },
  sectionSubtitle: { color: colors.muted, fontSize: 12, marginTop: 4 },
  myEntryCard: { marginTop: 16, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  myEntryHeader: { paddingHorizontal: 14, paddingTop: 14, paddingBottom: 10, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  myEntryHeading: { flex: 1, minWidth: 0 },
  myEntryEyebrow: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 0.8 },
  myEntryTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginTop: 2 },
  statusPill: { paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, backgroundColor: '#F2F3F4' },
  statusPillActive: { backgroundColor: '#E6F5EF' },
  statusPillText: { color: colors.muted, fontSize: 9, fontWeight: '900' },
  statusPillTextActive: { color: '#087554' },
  myVehicleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 14, marginBottom: 12, padding: 8, borderRadius: radius.sm, backgroundColor: '#F7FAFB' },
  myVehiclePhoto: { width: 64, height: 54, borderRadius: radius.sm },
  myVehicleCopy: { flex: 1, minWidth: 0 },
  myVehicleLabel: { color: colors.brandBlue, fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  myVehicleTitle: { color: colors.ink, fontSize: 14, fontWeight: '900', marginTop: 2 },
  myVehicleMeta: { color: colors.muted, fontSize: 11, marginTop: 3 },
  myEntryHint: { color: colors.muted, fontSize: 12, lineHeight: 18, marginHorizontal: 14, marginBottom: 12 },
  matchStatus: { color: colors.brandBlueDark, fontSize: 11, fontWeight: '700', marginHorizontal: 14, marginBottom: 12 },
  myEntrySwitchRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: 1, borderTopColor: colors.border },
  sectionMeta: { color: colors.brandBlue, fontSize: 9, fontWeight: '800', maxWidth: 170, textAlign: 'right' },
  selectionHelp: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 10, marginBottom: 12 },
  selectorButton: { minHeight: 112, padding: 8, borderRadius: radius.sm, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' },
  selectorPhoto: { width: 88, height: 94, borderRadius: 0 },
  selectorEmpty: { width: 94, height: 94, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EDF7FB' },
  selectorCopy: { flex: 1, minWidth: 0, paddingHorizontal: spacing.sm },
  selectorEyebrow: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.8 },
  selectorTitle: { color: colors.ink, fontSize: 16, fontWeight: '900', marginTop: 4 },
  selectorMeta: { color: colors.muted, fontSize: 12, marginTop: 6 },
  selectorAction: { minWidth: 68, alignItems: 'center', justifyContent: 'center', gap: 4, paddingRight: spacing.sm },
  selectorActionText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  matchCard: { borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: spacing.md, overflow: 'hidden' },
  faces: { flexDirection: 'row', alignItems: 'stretch' },
  vehicleFace: { flex: 1, minWidth: 0, alignItems: 'center', padding: spacing.sm },
  brand: { color: colors.ink, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  model: { minHeight: 26, color: colors.ink, fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 2 },
  vehicleMeta: { color: colors.muted, fontSize: 11, textAlign: 'center', marginTop: 3 },
  value: { color: colors.brandBlue, fontSize: 12, fontWeight: '900', marginTop: 4 },
  voteCountPill: { minWidth: 54, minHeight: 24, marginTop: 7, paddingHorizontal: 9, alignItems: 'center', justifyContent: 'center', borderRadius: radius.sm, backgroundColor: '#E7F4FA', borderWidth: 1, borderColor: '#B7DCEB' },
  voteCountText: { color: colors.brandBlueDark, fontSize: 9, fontWeight: '900', letterSpacing: 0.35 },
  voteButton: { minHeight: 48, alignSelf: 'stretch', borderRadius: radius.sm, justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 10, marginTop: 10, backgroundColor: colors.brandBlue },
  voteButtonSelected: { backgroundColor: '#07866F' },
  voteButtonText: { color: colors.surface, fontSize: 12, fontWeight: '900', textAlign: 'center' },
  pressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  disabled: { opacity: 0.5 },
  liveVotes: { color: colors.muted, fontSize: 9, textAlign: 'center', padding: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  resultText: { color: colors.brandBlue, fontSize: 11, textAlign: 'center', fontWeight: '900', padding: spacing.sm, borderTopWidth: 1, borderTopColor: colors.border },
  feedNavigation: { minHeight: 42, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: '#F7FAFB' },
  feedNavButton: { minWidth: 76, minHeight: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  feedNavText: { color: colors.brandBlue, fontSize: 12, fontWeight: '800' },
  feedDots: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  feedDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#BCCAD0' },
  feedDotActive: { width: 12, backgroundColor: colors.primary },
  notice: { minHeight: 88, borderRadius: radius.sm, padding: 16, flexDirection: 'row', gap: 12, alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  noticeCopy: { flex: 1, minWidth: 0 },
  noticeTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  noticeText: { color: colors.muted, fontSize: 12, lineHeight: 19, marginTop: 4 },
  historyRow: { minHeight: 86, borderRadius: radius.sm, padding: 16, gap: 12, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, marginBottom: 8 },
  historyTitle: { color: colors.ink, fontSize: 12, lineHeight: 19, fontWeight: '800' },
  historyDate: { color: colors.muted, fontSize: 11, marginTop: 6 },
  historyResult: { alignItems: 'flex-end' },
  historyScore: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  historyOutcome: { color: colors.brandBlue, fontSize: 10, fontWeight: '800', marginTop: 4, maxWidth: 90, textAlign: 'right' },
});
