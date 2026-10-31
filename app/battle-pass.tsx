import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useMutation, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { BP_ACTIVITY_XP, BP_REWARDS, BP_LEVELS, BP_XP_PER_LEVEL, type BpReward } from '@/shared/battlePass';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { useSafeRouter } from '@/lib/navigation';
import { useMinuteRefreshKey } from '@/hooks/useClockRefresh';
import { useWeeklyMissions } from '@/hooks/api/useWeeklyMissions';
import { claimableBattlePassCount, claimableMissionCount } from '@/lib/rewardReadiness';
import { errorMessage } from '@/lib/errors';
import { ChestImage } from '@/components/tk/ChestArtwork';
import { BadgeGlyph } from '@/components/ui/BadgeChip';
import { badgeById } from '@/data/badges';
import { Ionicons } from '@expo/vector-icons';
import type { Href } from 'expo-router';

const tkIcon = require('@/assets/images/currencies/tk-token.png');
const promotionIcon = require('@/assets/images/currencies/promotion-token.png');
const gameCashArt = require('@/assets/images/currencies/game-cash-bundles.png');

function rewardLabel(reward: BpReward) {
  switch (reward.kind) {
    case 'cash': return `${reward.amount.toLocaleString('tr-TR')} oyun parası`;
    case 'tk': return `${reward.amount} TK Jetonu`;
    case 'promotion': return `${reward.amount} Öne çıkarma hakkı`;
    case 'chest': return reward.tier === 'city' ? 'Şehir Sandığı' : 'Garaj Sandığı';
    case 'badge': return 'Sezon rozeti';
    case 'frame': return 'Sezon çerçevesi';
  }
}

const xpTasks = [
  { title: 'Günlük giriş', detail: 'Her gün bir kez', xp: BP_ACTIVITY_XP.dailyCheckIn, route: null },
  { title: 'Aracı Bil', detail: 'Günlük turu bitir', xp: BP_ACTIVITY_XP.dailyQuiz, route: '/car-quiz' },
  { title: 'Günlük Düello', detail: 'Bir oy kullan', xp: BP_ACTIVITY_XP.dailyDuel, route: '/daily-duel' },
  { title: 'Haftalık görev', detail: 'Ödülünü al', xp: BP_ACTIVITY_XP.weeklyMission, route: '/missions' },
] as const;

export default function BattlePassScreen() {
  const features = useQuery(api.releaseFeatures.publicState, {});
  const router = useSafeRouter();
  if (!features?.battlePass) return <ScreenSafeArea><MarketHeader title="Battle Pass" compact onBack={() => router.back()} /><Text style={{ padding: 20 }}>{features === undefined ? 'Durum kontrol ediliyor…' : 'Battle Pass henüz açılmadı.'}</Text></ScreenSafeArea>;
  return <BattlePassContent />;
}

function BattlePassContent() {
  const router = useSafeRouter();
  const { width: screenWidth } = useWindowDimensions();
  const rewardWidth = Math.max(68, Math.min(94, (screenWidth - 32 - 24) / 4.35));
  const rewardStep = rewardWidth + 6;
  const rewardScroll = useRef<ScrollView>(null);
  const lastAutoScrolledLevel = useRef<number | null>(null);
  const refreshKey = useMinuteRefreshKey();
  const state = useQuery(api.battlePass.status, { refreshKey });
  const weeklyMissions = useWeeklyMissions();
  const checkIn = useMutation(api.battlePass.checkIn);
  const claim = useMutation(api.battlePass.claim);
  const claimAll = useMutation(api.battlePass.claimAll);
  const [busy, setBusy] = useState<number | 'checkin' | 'all' | null>(null);
  const [section, setSection] = useState<'tasks' | 'rewards'>('rewards');
  const sectionEntrance = useRef(new Animated.Value(0)).current;
  const seasonPreviewBadge = !state?.active ? badgeById('bp-season-one') : null;
  const currentXp = state?.xp ?? 0;
  const currentLevel = state?.level ?? 0;
  const unclaimedCount = claimableBattlePassCount(state);
  const firstUnclaimedLevel = state?.active
    ? BP_REWARDS.find(({ level }) => level <= currentLevel && !state.claimedLevels.includes(level))?.level
    : undefined;
  const readyMissions = claimableMissionCount(weeklyMissions);
  const readyTasks = (state?.active && !state.checkedInToday ? 1 : 0) + readyMissions;
  const journeySteps = Math.min(BP_LEVELS, Math.max(0, currentXp / BP_XP_PER_LEVEL));
  const pathLength = (BP_LEVELS - 1) * rewardStep + rewardWidth / 2;
  const pathFillLength = journeySteps < 1
    ? journeySteps * rewardWidth / 2
    : rewardWidth / 2 + (journeySteps - 1) * rewardStep;
  const nextLevel = Math.min(BP_LEVELS, currentLevel + 1);
  const xpToNextLevel = currentLevel >= BP_LEVELS ? BP_XP_PER_LEVEL : currentXp % BP_XP_PER_LEVEL;
  const focusLevel = firstUnclaimedLevel ?? currentLevel;
  const scrollToCurrentLevel = () => rewardScroll.current?.scrollTo({ x: Math.max(0, focusLevel - 2) * rewardStep, animated: true });
  useEffect(() => {
    if (section !== 'rewards') return;
    lastAutoScrolledLevel.current = null;
    const timer = setTimeout(() => {
      scrollToCurrentLevel();
      lastAutoScrolledLevel.current = focusLevel;
    }, 80);
    return () => clearTimeout(timer);
  }, [focusLevel, rewardStep, section]);
  useEffect(() => {
    sectionEntrance.setValue(0);
    const animation = Animated.timing(sectionEntrance, { toValue: 1, duration: 320,
      easing: Easing.out(Easing.cubic), useNativeDriver: true });
    animation.start();
    return () => animation.stop();
  }, [section, sectionEntrance]);
  const doCheckIn = async () => {
    if (busy) return;
    setBusy('checkin');
    try {
      const added = await checkIn({});
      Alert.alert(added ? 'Günlük giriş tamam' : 'Bugün zaten giriş yaptın', added ? `+${BP_ACTIVITY_XP.dailyCheckIn} BP XP kazandın.` : 'Yarın tekrar BP XP kazanabilirsin.');
    } catch (error) { Alert.alert('Giriş kaydedilemedi', errorMessage(error, 'Lütfen tekrar dene.')); }
    finally { setBusy(null); }
  };
  const doClaim = async (level: number) => {
    if (busy) return;
    setBusy(level);
    try {
      await claim({ level });
      Alert.alert('Ödül alındı', BP_REWARDS[level - 1].rewards.map(rewardLabel).join(' ve '));
    } catch (error) {
      const message = errorMessage(error, 'Lütfen tekrar dene.');
      Alert.alert('Ödül alınamadı', message, message.includes('Sandık envanteriniz dolu') ? [
        { text: 'Tamam', style: 'cancel' },
        { text: 'Envantere git', onPress: () => router.push('/tk-shop') },
      ] : undefined);
    }
    finally { setBusy(null); }
  };
  const doClaimAll = async () => {
    if (busy || unclaimedCount === 0) return;
    setBusy('all');
    try {
      const count = await claimAll({});
      Alert.alert('Ödüller alındı', `${count} seviye ödülü hesabına eklendi.`);
    } catch (error) {
      const message = errorMessage(error, 'Lütfen tekrar dene.');
      Alert.alert('Ödüller alınamadı', message, message.includes('Sandık envanteriniz dolu') ? [
        { text: 'Tamam', style: 'cancel' },
        { text: 'Envantere git', onPress: () => router.push('/tk-shop') },
      ] : undefined);
    }
    finally { setBusy(null); }
  };
  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title="Battle Pass" compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <View style={styles.heroRow}>
          <View style={styles.heroCopy}>
            <Text style={styles.eyebrow}>BATTLE PASS {state?.active ? '' : '· SEZON 1'}</Text>
            <Text style={styles.title}>{state?.title ?? 'Sezon yakında'}</Text>
            <Text style={styles.meta}>{state ? `Bitiş · ${new Date(state.endsAt).toLocaleDateString('tr-TR')}` : 'Bitiş tarihi henüz açıklanmadı'}</Text>
            {unclaimedCount > 0 ? <Text style={styles.heroReady}>{unclaimedCount} SEVİYE ÖDÜLÜ TOPLANMAYI BEKLİYOR</Text> : null}
          </View>
          <View style={styles.heroBadge} accessibilityLabel={`BP seviyesi ${currentLevel}`}>
            {seasonPreviewBadge ? <BadgeGlyph badge={seasonPreviewBadge} size={68} />
              : <View style={styles.heroBadgeFallback}><Ionicons name="trophy-outline" size={34} color="#D8B96B" /></View>}
            <View style={styles.heroLevel}><Text style={styles.heroLevelText}>{currentLevel}</Text></View>
          </View>
        </View>
      </View>
      <View style={styles.tabs} accessibilityRole="tablist">
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: section === 'rewards' }} onPress={() => setSection('rewards')}
          style={[styles.tab, section === 'rewards' && styles.tabActive]}>
          <Text style={[styles.tabText, section === 'rewards' && styles.tabTextActive]}>Ödül Yolu</Text>
          {unclaimedCount > 0 ? <View style={styles.tabBadge}><Text style={styles.tabBadgeText}>{unclaimedCount}</Text></View> : null}
        </Pressable>
        <Pressable accessibilityRole="tab" accessibilityState={{ selected: section === 'tasks' }} onPress={() => setSection('tasks')}
          style={[styles.tab, section === 'tasks' && styles.tabActive]}>
          <Text style={[styles.tabText, section === 'tasks' && styles.tabTextActive]}>Görevler</Text>
          {readyTasks > 0 ? <View style={styles.tabBadge}><Text style={styles.tabBadgeText}>{readyTasks}</Text></View> : null}
        </Pressable>
      </View>
      <Animated.View style={{ opacity: sectionEntrance,
        transform: [{ translateY: sectionEntrance.interpolate({ inputRange: [0, 1], outputRange: [10, 0] }) }] }}>
      {section === 'tasks' ? <>
      <View style={styles.sectionTop}><Text style={styles.sectionTitle}>BP GÖREVLERİ</Text><Text style={styles.sectionNote}>100 XP = 1 SEVİYE</Text></View>
      {!state?.active ? <Text style={styles.tasksNotice}>BP XP, sezon başladığında kazanılır.</Text> : null}
      <View style={styles.tasks}>
        {xpTasks.map((task, index) => {
          const isDaily = index === 0;
          const done = index === 0 ? !!state?.checkedInToday
            : index === 1 ? !!state?.quizCompletedToday
              : index === 2 ? !!state?.duelVotedToday : false;
          const ready = state?.active && (isDaily ? !done : task.route === '/missions' && readyMissions > 0);
          const canOpen = isDaily ? !!state?.active && !done && !busy : true;
          return <Pressable key={task.title} accessibilityRole="button"
            accessibilityLabel={`${task.title}, ${task.xp} BP XP${done ? ', XP alındı' : ''}`}
            disabled={!canOpen}
            onPress={() => isDaily ? void doCheckIn() : router.push(task.route as Href)}
            style={[styles.taskRow, index > 0 && styles.taskBorder, ready && styles.taskRowReady]}>
            <View style={styles.taskIndex}><Text style={styles.taskIndexText}>{index + 1}</Text></View>
            <View style={styles.taskCopy}><Text style={styles.taskTitle}>{task.title}</Text><Text style={styles.taskDetail}>{task.detail}</Text></View>
            <View style={styles.taskRight}><Text style={styles.taskXp}>+{task.xp} XP</Text><Text style={[styles.taskAction, ready && styles.taskActionReady]}>{done ? 'XP ALINDI' : isDaily && !state?.active ? 'SEZONDA AÇILIR' : busy === 'checkin' && isDaily ? '…' : ready ? isDaily ? 'AL ›' : `${readyMissions} ÖDÜL HAZIR ›` : 'AÇ ›'}</Text></View>
          </Pressable>;
        })}
      </View>
      </> : <>
        <View style={styles.sectionTop}><Text style={styles.sectionTitle}>ÖDÜL YOLU</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={`${unclaimedCount} ödülü topluca al`}
            disabled={unclaimedCount === 0 || !!busy} onPress={() => void doClaimAll()}
            style={[styles.claimAllButton, (unclaimedCount === 0 || !!busy) && styles.claimAllDisabled]}>
            <Text style={[styles.claimAllText, (unclaimedCount === 0 || !!busy) && styles.claimAllTextDisabled]}>{busy === 'all' ? 'TOPLANIYOR…' : 'HEPSİNİ TOPLA'}</Text>
          </Pressable>
        </View>
        <ScrollView ref={rewardScroll} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.track}
          decelerationRate="fast" snapToInterval={rewardStep} onContentSizeChange={() => {
            if (lastAutoScrolledLevel.current === focusLevel) return;
            scrollToCurrentLevel();
            lastAutoScrolledLevel.current = focusLevel;
          }}>
          <View style={[styles.pathRail, { width: pathLength }]}>
            <View style={[styles.pathRailFill, { width: pathFillLength }]} />
          </View>
          {BP_REWARDS.map(({ level, rewards }) => {
            const claimed = state?.claimedLevels.includes(level) ?? false;
            const unlocked = !!state?.active && state.level >= level;
            const locked = !unlocked && !claimed;
            const chest = rewards.find(reward => reward.kind === 'chest');
            const icon = rewards.find(reward => reward.kind === 'tk' || reward.kind === 'promotion');
            const badge = rewards.find(reward => reward.kind === 'badge');
            return <View key={level} style={[styles.rewardColumn, { width: rewardWidth }]}>
              <View style={styles.pathLabelSlot}>{level === nextLevel ? <Text style={styles.pathXpLabel}>{currentLevel >= BP_LEVELS ? 'TAMAMLANDI' : `${xpToNextLevel}/${BP_XP_PER_LEVEL} XP`}</Text> : null}</View>
              <View style={[styles.pathNode, level <= currentLevel && styles.pathNodeReached, level === nextLevel && state?.active && styles.pathNodeNext]} />
              <View style={[styles.reward, chest && styles.rewardMilestone, locked && styles.rewardLocked, unlocked && !claimed && styles.rewardReady, claimed && styles.rewardClaimed]}>
              <View style={styles.rewardHeader}><Text style={styles.rewardLevel}>{level}</Text>{locked ? <Ionicons name="lock-closed" size={10} color="#87928D" /> : null}</View>
              <View style={[styles.rewardVisual, locked && styles.rewardVisualLocked]}>{chest?.kind === 'chest' ? <ChestImage tier={chest.tier} size={43} />
                : icon?.kind === 'tk' || icon?.kind === 'promotion' ? <Image source={icon.kind === 'tk' ? tkIcon : promotionIcon} style={styles.rewardImage} resizeMode="contain" />
                  : badge?.kind === 'badge' && badgeById(badge.badgeId) ? <BadgeGlyph badge={badgeById(badge.badgeId)!} size={43} />
                    : rewards.some(reward => reward.kind === 'cash') ? <Image source={gameCashArt} style={styles.gameCashImage} resizeMode="contain" accessibilityLabel="Oyun parası desteleri" />
                      : <Text style={styles.rewardGlyph}>◇</Text>}</View>
              <Text style={styles.rewardName} numberOfLines={3}>{rewards.map(rewardLabel).join(' + ')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={locked ? `Seviye ${level} ödülü kilitli` : `Seviye ${level} ödülünü al`} disabled={!unlocked || claimed || !!busy}
                onPress={() => void doClaim(level)} style={[styles.claimButton, (!unlocked || claimed) && styles.claimDisabled]}>
                <Text style={[styles.claimText, (!unlocked || claimed) && styles.claimTextDisabled]}>{claimed ? 'ALINDI' : unlocked ? 'ÖDÜLÜ AL' : 'KİLİTLİ'}</Text>
              </Pressable>
              </View>
            </View>;
          })}
        </ScrollView>
        <Text style={styles.currencyNote}>Oyun parası yalnızca Sarı Araba'da kullanılır; gerçek paraya çevrilemez.</Text>
      </>}
      </Animated.View>
    </ScrollView>
  </ScreenSafeArea>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#F4F3EF' }, content: { padding: 16, paddingBottom: 42 },
  hero: { backgroundColor: '#101D20', borderRadius: 17, padding: 18 },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  heroCopy: { flex: 1, gap: 5 },
  heroBadge: { width: 72, height: 72, alignItems: 'center', justifyContent: 'center' },
  heroBadgeFallback: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#1D3835',
    borderWidth: 1, borderColor: '#426A59', alignItems: 'center', justifyContent: 'center' },
  heroLevel: { position: 'absolute', right: 0, bottom: 0, minWidth: 23, height: 23, paddingHorizontal: 4,
    borderRadius: 12, backgroundColor: '#D8B96B', borderWidth: 2, borderColor: '#101D20', alignItems: 'center', justifyContent: 'center' },
  heroLevelText: { color: '#102C28', fontSize: 11, fontWeight: '900' },
  eyebrow: { color: '#D8B96B', fontSize: 11, fontWeight: '900', letterSpacing: 2 },
  title: { color: '#FFFFFF', fontSize: 25, fontWeight: '900' },
  meta: { color: '#BBC8C5', fontSize: 13, fontWeight: '700' },
  heroReady: { color: '#FFE08A', fontSize: 10, fontWeight: '900', marginTop: 7 },
  tabs: { marginTop: 16, backgroundColor: '#E7EAE5', borderRadius: 12, padding: 4, flexDirection: 'row', gap: 4 },
  tab: { flex: 1, minHeight: 42, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  tabActive: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#D8DFD8' },
  tabText: { color: '#788782', fontSize: 13, fontWeight: '800' },
  tabTextActive: { color: '#123B34' },
  tabBadge: { minWidth: 18, height: 18, paddingHorizontal: 4, borderRadius: 9, marginLeft: 5, backgroundColor: '#D8B96B', alignItems: 'center', justifyContent: 'center' },
  tabBadgeText: { color: '#102C28', fontSize: 10, fontWeight: '900' },
  sectionTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 22, marginBottom: 10 },
  sectionTitle: { color: '#103B34', fontSize: 14, fontWeight: '900', letterSpacing: 1.2 },
  sectionNote: { color: '#77837F', fontSize: 11, fontWeight: '700' },
  claimAllButton: { backgroundColor: '#0D6755', borderRadius: 8, paddingHorizontal: 10, minHeight: 30, justifyContent: 'center' },
  claimAllDisabled: { backgroundColor: '#E2E8E2' },
  claimAllText: { color: '#FFFFFF', fontSize: 10, fontWeight: '900' },
  claimAllTextDisabled: { color: '#81908A' },
  tasksNotice: { color: '#788780', fontSize: 11, marginBottom: 10 },
  tasks: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E0E4DF', borderRadius: 14, overflow: 'hidden' },
  taskRow: { minHeight: 64, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 11 },
  taskRowReady: { backgroundColor: '#FFF5D4' },
  taskBorder: { borderTopWidth: 1, borderTopColor: '#EEF0ED' },
  taskIndex: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#EDF3EF', alignItems: 'center', justifyContent: 'center' },
  taskIndexText: { color: '#0F594C', fontSize: 12, fontWeight: '900' },
  taskCopy: { flex: 1, gap: 2 }, taskTitle: { color: '#162C27', fontSize: 13, fontWeight: '800' },
  taskDetail: { color: '#83918C', fontSize: 11, fontWeight: '600' },
  taskRight: { alignItems: 'flex-end', gap: 3 }, taskXp: { color: '#A77720', fontSize: 12, fontWeight: '900' },
  taskAction: { color: '#81908A', fontSize: 9, fontWeight: '900', letterSpacing: 0.5 },
  taskActionReady: { color: '#936000' },
  track: { gap: 6, paddingRight: 16, position: 'relative' },
  pathRail: { position: 'absolute', left: 0, top: 24, height: 5, borderRadius: 3, backgroundColor: '#D8DFD8', overflow: 'hidden' },
  pathRailFill: { height: 5, borderRadius: 3, backgroundColor: '#D1A651' },
  rewardColumn: { alignItems: 'center' },
  pathLabelSlot: { height: 18, justifyContent: 'center', alignItems: 'center' },
  pathXpLabel: { color: '#9B6D18', fontSize: 9, fontWeight: '900' },
  pathNode: { width: 16, height: 16, borderRadius: 8, borderWidth: 3, borderColor: '#D8DFD8', backgroundColor: '#F4F3EF', marginBottom: 9 },
  pathNodeReached: { borderColor: '#D1A651', backgroundColor: '#D1A651' },
  pathNodeNext: { borderColor: '#D1A651', backgroundColor: '#FFFFFF' },
  reward: { width: '100%', minHeight: 164, backgroundColor: '#FFFFFF', borderRadius: 10,
    borderColor: '#DDE3DC', borderWidth: 1, padding: 6, alignItems: 'center' },
  rewardMilestone: { borderColor: '#BD9950', backgroundColor: '#FAF6EC' },
  rewardReady: { borderColor: '#C88D08', borderWidth: 2, backgroundColor: '#FFF3C5' },
  rewardLocked: { backgroundColor: '#F1F3F0', borderColor: '#D8DFD8' }, rewardClaimed: { opacity: 0.65 },
  rewardHeader: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  rewardLevel: { color: '#697875', fontSize: 11, fontWeight: '900' },
  rewardVisual: { height: 53, alignItems: 'center', justifyContent: 'center' }, rewardVisualLocked: { opacity: 0.5 }, rewardImage: { width: 43, height: 43 },
  rewardGlyph: { fontSize: 33, color: '#BE9851', fontWeight: '700' },
  gameCashImage: { width: 50, height: 50 },
  rewardName: { color: '#1B302B', textAlign: 'center', fontSize: 9, fontWeight: '800', minHeight: 38, lineHeight: 12 },
  currencyNote: { marginTop: 11, color: '#687A73', fontSize: 10, lineHeight: 14 },
  claimButton: { marginTop: 'auto', backgroundColor: '#006F5A', width: '100%', minHeight: 29, borderRadius: 6, justifyContent: 'center', alignItems: 'center' },
  claimDisabled: { backgroundColor: '#DDE4DE' }, claimText: { color: '#FFFFFF', fontSize: 8, fontWeight: '900', textAlign: 'center' }, claimTextDisabled: { color: '#6F8077' },
});
