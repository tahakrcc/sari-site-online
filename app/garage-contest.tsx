import { useScreenNow } from '@/hooks/useScreenNow';
import { ModalScrollArea } from '@/components/ui/ModalScrollArea';
import { AppModal as Modal } from '@/components/ui/AppModal';
import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { Redirect } from 'expo-router';
import { GARAGE_CONTEST_VOTE_MIN_LEVEL, GARAGE_CONTEST_JOIN_MIN_LEVEL } from '@/shared/economyConfig';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import { formatCountdown, formatDateTime } from '@/lib/dateTime';
import { useCurrentGarageContest, useGarageContestEntries, useGarageContestMutations, usePreviousGarageContestWinner } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { useLocale } from '@/providers/LocaleProvider';
import { GuideTarget } from '@/components/tutorial/GuideTargets';
import { errorMessage } from '@/lib/errors';

export default function GarageContestScreen() {
  const level = usePlayerStore((state) => state.player.level);
  if (level < GARAGE_CONTEST_VOTE_MIN_LEVEL) return <Redirect href="/" />;
  return <EligibleGarageContestScreen />;
}

function EligibleGarageContestScreen() {
  const router = useSafeRouter();
  const { locale, t } = useLocale();
  const player = usePlayerStore((state) => state.player);
  const contest = useCurrentGarageContest();
  const previousWinner = usePreviousGarageContestWinner();
  const { joinContest, voteInContest } = useGarageContestMutations();
  const contestEntries = useGarageContestEntries();
  const now = useScreenNow(1_000);
  const [error, setError] = useState('');
  const [rulesOpen, setRulesOpen] = useState(false);
  const [voteConfirmOpen, setVoteConfirmOpen] = useState(false);
  const [voteRulesAccepted, setVoteRulesAccepted] = useState(false);
  const [pendingVoteEntryId, setPendingVoteEntryId] = useState<string | null>(null);

  const ranked = contestEntries.entries ?? [];
  const rewards = contest?.rewards ?? [];
  const endsAt = contest?.endsAt ?? new Date().toISOString();
  const joined = Boolean(contest?.myEntryId);
  const votedEntryId = contest?.myVoteEntryId ?? null;
  const usedVote = Boolean(votedEntryId);
  const canVote = player.level >= GARAGE_CONTEST_VOTE_MIN_LEVEL;
  const canJoin = player.level >= GARAGE_CONTEST_JOIN_MIN_LEVEL;
  const hasGallery = Boolean(player.gallery);
  const hasShowcaseVehicle = player.showcaseVehicleIds.length > 0;


  const join = async () => {
    setError('');
    try { await joinContest({}); }
    catch (reason) { setError(errorMessage(reason, 'Katılım tamamlanamadı. Lütfen tekrar dene.')); }
  };

  const handleJoinPress = () => {
    if (!canJoin) return;
    if (!hasGallery) {
      router.push('/gallery/manage');
    } else if (!hasShowcaseVehicle) {
      router.push('/profile/showcase');
    } else {
      void join();
    }
  };

  const castVote = async (entryId: string) => {
    setError('');
    try { await voteInContest({ entryId: entryId as any }); }
    catch (reason) { setError(errorMessage(reason, 'Oy kullanılamadı. Lütfen tekrar dene.')); }
  };

  // Oy vermeden önce kuralların kabulü zorunlu. Kabul edilmemişse onay ekranı açılır.
  const vote = async (entryId: string) => {
    if (!voteRulesAccepted) {
      setPendingVoteEntryId(entryId);
      setVoteConfirmOpen(true);
      return;
    }
    await castVote(entryId);
  };

  const acceptRulesAndVote = async () => {
    setVoteRulesAccepted(true);
    setVoteConfirmOpen(false);
    const entryId = pendingVoteEntryId;
    setPendingVoteEntryId(null);
    if (entryId) await castVote(entryId);
  };

  return <ScreenSafeArea style={styles.screen}>
    <MarketHeader title={t('contest.title')} compact onBack={() => router.back()} />
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.hero}>
        <Text style={styles.crown}>♛</Text>
        <Text style={styles.heroTitle}>{t('contest.heading')}</Text>
        <Text style={styles.heroText}>Oyuncular oy verir; hafta sonunda ilk 3 galeri ödül kazanır.</Text>
        <View style={styles.timer}>
          <Text style={styles.timerLabel}>KALAN SÜRE</Text>
          <Text style={styles.timerValue}>{formatCountdown(Date.parse(endsAt), now, locale)}</Text>
          <Text style={styles.endTime}>Bitiş: {formatDateTime(Date.parse(endsAt), locale)}</Text>
        </View>
      </View>
      <Pressable accessibilityLabel="Oylama kurallarını aç" onPress={() => setRulesOpen(true)} style={styles.rulesButton}><AppIcon name="document" size={15} color={colors.brandBlue} /><Text style={styles.rulesButtonText}>Oylama Kuralları ve Ödül Koşulları</Text><AppIcon name="right" size={13} color={colors.subtle} /></Pressable>

      <View style={styles.previous}>
        <Text style={styles.previousLabel}>GEÇEN HAFTANIN BİRİNCİSİ</Text>
        <Text style={styles.previousName}>♛ {previousWinner?.galleryName ?? 'Henüz sonuçlanan hafta yok'}</Text>
        <Text style={styles.previousMeta}>{previousWinner ? `${previousWinner.voteCount} oy · ${formatPrice(rewards[0]?.amount ?? 1_000_000)} ödül` : 'İlk oylama tamamlandığında otomatik yayınlanacak.'}</Text>
      </View>

      {!joined ? <Pressable accessibilityRole="button" accessibilityLabel={!canJoin ? `Galeriyle katılmak için Seviye ${GARAGE_CONTEST_JOIN_MIN_LEVEL} gerekli` : !hasGallery ? 'Galeri kur' : !hasShowcaseVehicle ? 'Vitrine araç ekle' : 'Galeri oylamasına katıl'} disabled={!canJoin} onPress={handleJoinPress} style={[styles.joinButton, !canJoin && styles.joinDisabled]}><AppIcon name={canJoin ? 'rare' : 'lock'} size={18} color={colors.ink} /><Text style={styles.joinText}>{!canJoin ? `Galerinle katılım Seviye ${GARAGE_CONTEST_JOIN_MIN_LEVEL}'te açılır` : !hasGallery ? 'Önce galeri kur' : !hasShowcaseVehicle ? 'Vitrinde araç yok · Araç ekle' : 'Galerimle Oylamaya Katıl'}</Text></Pressable> : <View style={styles.joined}><AppIcon name="verified" size={17} color={colors.success} /><Text style={styles.joinedText}>Galerin bu haftaki oylamaya katılıyor.</Text></View>}
      {error ? <View style={styles.error}><Text style={styles.errorText}>{error}</Text>{error.includes('vitrinde en az bir araç') ? <Pressable accessibilityRole="button" onPress={() => router.push('/profile/showcase')} style={styles.errorAction}><Text style={styles.errorActionText}>Vitrine araç ekle →</Text></Pressable> : null}</View> : null}

      <GuideTarget id="contest.vote"><View style={styles.sectionRow}><Text style={styles.sectionTitle}>Canlı Sıralama</Text><Text style={styles.sectionMeta}>{ranked.length} galeri</Text></View></GuideTarget>
      {!canVote ? <View style={styles.levelNotice}><AppIcon name="lock" size={14} color={colors.primaryDark} /><Text style={styles.levelNoticeText}>Oy kullanmak için Seviye {GARAGE_CONTEST_VOTE_MIN_LEVEL} gerekli (şu an Seviye {player.level}).</Text></View> : null}

      {ranked.map((entry, index) => {
        const own = entry.playerId === player.id;
        const voted = votedEntryId === entry.id;
        const reward = rewards[index];
        const initials = (entry.galleryName.trim() || 'G').split(/\\s+/).map((part) => part[0]).join('').slice(0, 2).toLocaleUpperCase(runtimeLocaleTag());
        return <View key={entry.id} style={[styles.card, index < 3 && styles.prizeCard]}>
          <View style={styles.rank}><Text style={styles.rankText}>{index === 0 ? '♛' : index + 1}</Text></View>
          <View style={styles.galleryLogo}><Text style={styles.galleryLogoText}>{initials}</Text></View>
          <View style={styles.copy}>
            <Text style={styles.galleryName}>{entry.galleryName}</Text>
            <Text style={styles.playerName}>{entry.playerName}</Text>
            <View style={styles.scoreRow}><Text style={styles.voteCount}>{entry.score} OY</Text>{reward ? <Text style={styles.prize}>{formatPrice(reward.amount)} · {reward.xp} XP</Text> : null}</View>
            {!own ? <Pressable accessibilityLabel={`${entry.galleryName} için oy ver`} disabled={usedVote || !canVote} onPress={() => vote(entry.id)} style={[styles.voteButton, (usedVote || !canVote) && styles.voteDisabled, voted && styles.voted]}><Text style={[styles.voteText, voted && styles.votedText, !canVote && styles.voteTextDisabled]}>{!canVote ? `SEVİYE ${GARAGE_CONTEST_VOTE_MIN_LEVEL} GEREKLİ` : voted ? 'OYUN VERİLDİ' : usedVote ? 'OY HAKKI KULLANILDI' : 'OY VER'}</Text></Pressable> : <Text style={styles.ownLabel}>SENİN GALERİN</Text>}
          </View>
        </View>;
      })}
      {contestEntries.canLoadMore ? <Pressable onPress={() => contestEntries.loadMore(20)} style={styles.rulesClose}><Text style={styles.rulesCloseText}>Daha fazla galeri göster</Text></Pressable> : null}

      <View style={styles.rewards}>
        <Text style={styles.rewardsTitle}>Haftalık Ödüller</Text>
        {rewards.map((reward) => <Text key={reward.rank} style={styles.reward}>{reward.rank}. galeri · {formatPrice(reward.amount)} · {reward.xp} XP</Text>)}
        <Text style={styles.reward}>♛ Birinciye Haftanın Galerisi rozeti ve ana sayfa görünürlüğü</Text>
        <Text style={styles.rewardNote}>Lig ve günlük pasif gelir yoktur. Ödüller yalnızca haftalık oylama sonunda verilir.</Text>
      </View>
    </ScrollView>
    <Modal visible={voteConfirmOpen} transparent animationType="fade" onRequestClose={() => setVoteConfirmOpen(false)}>
      <ModalScrollArea style={styles.rulesOverlay}><View style={styles.rulesDialog}>
        <Text style={styles.rulesTitle}>Oy vermeden önce kuralları kabul et</Text>
        <View style={styles.rulesScroll}>
          <Rule number="1" text="Katılım ücretsizdir; satın alma, reklam izleme veya gerçek para harcama şartı yoktur." />
          <Rule number="2" text={`Seviye ${GARAGE_CONTEST_VOTE_MIN_LEVEL} ve üzeri oyuncular haftada bir oy kullanabilir; kendi galerisine oy veremez.`} />
          <Rule number="3" text="Sıralama geçerli oyuncu oylarına göre yapılır. Eşitlikte daha erken katılan galeri üstte yer alır." />
          <Rule number="4" text="İlk üç galeri yalnızca oyun içi sanal para, XP ve rozet kazanır; ödüllerin gerçek para karşılığı yoktur." />
          <Rule number="5" text="Hile, çoklu hesap veya oy manipülasyonu tespitinde oy ve ödül iptal edilebilir." />
          <Text style={styles.appleNotice}>Oy vererek yukarıdaki kuralları kabul etmiş olursun.</Text>
        </View>
        <Pressable accessibilityLabel="Kuralları kabul et ve oy ver" onPress={acceptRulesAndVote} style={styles.rulesClose}><Text style={styles.rulesCloseText}>Kuralları kabul et ve oy ver</Text></Pressable>
        <Pressable accessibilityLabel="Vazgeç" onPress={() => { setVoteConfirmOpen(false); setPendingVoteEntryId(null); }} style={styles.voteCancel}><Text style={styles.voteCancelText}>Vazgeç</Text></Pressable>
      </View></ModalScrollArea>
    </Modal>
    <Modal visible={rulesOpen} transparent animationType="fade" onRequestClose={() => setRulesOpen(false)}>
      <ModalScrollArea style={styles.rulesOverlay}><View style={styles.rulesDialog}>
        <Text style={styles.rulesTitle}>Haftanın Galerisi · Oylama Kuralları</Text>
        <View style={styles.rulesScroll}>
          <Rule number="1" text="Katılım ücretsizdir; satın alma, reklam izleme veya gerçek para harcama şartı yoktur." />
          <Rule number="2" text="Aktif galerisi ve vitrinde en az bir aracı bulunan oyuncular, her takvim haftasında bir kez katılabilir." />
          <Rule number="3" text={`Seviye ${GARAGE_CONTEST_VOTE_MIN_LEVEL} ve üzerindeki oyuncular haftada bir oy kullanabilir; kendi galerisine oy veremez. Galeriyle katılım Seviye ${GARAGE_CONTEST_JOIN_MIN_LEVEL}'te açılır.`} />
          <Rule number="4" text="Sıralama geçerli oyuncu oylarına göre yapılır. Eşitlikte daha erken katılan galeri üst sırada yer alır." />
          <Rule number="5" text="İlk üç galeri yalnızca oyun içi sanal para, XP ve görünürlük rozeti kazanır. Ödüllerin gerçek para karşılığı yoktur ve devredilemez." />
          <Rule number="6" text="Hile, çoklu hesap, oy manipülasyonu veya kötüye kullanım tespitinde katılım ve ödül iptal edilebilir." />
          <Rule number="7" text="Başlangıç ve bitiş zamanı ekrandaki sayaçta gösterilir; sonuçlar dönem bitiminde otomatik kesinleşir." />
          <Text style={styles.appleNotice}>Apple bu oylamanın sponsoru değildir; oylamayla hiçbir şekilde bağlantılı değildir.</Text>
        </View>
        <Pressable accessibilityLabel="Kuralları kapat" onPress={() => setRulesOpen(false)} style={styles.rulesClose}><Text style={styles.rulesCloseText}>Anladım</Text></Pressable>
      </View></ModalScrollArea>
    </Modal>
  </ScreenSafeArea>;
}

function Rule({ number, text }: { number: string; text: string }) {
  return <View style={styles.rule}><Text style={styles.ruleNumber}>{number}</Text><Text style={styles.ruleText}>{text}</Text></View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background }, content: { paddingBottom: spacing.xxxl }, hero: { alignItems: 'center', padding: spacing.xxl, backgroundColor: '#25202B' }, crown: { color: colors.primary, fontSize: 38 }, heroTitle: { color: colors.surface, fontSize: 18, fontWeight: '900', marginTop: spacing.sm }, heroText: { color: '#D8CFDF', fontSize: 8, marginTop: 5 }, timer: { alignItems: 'center', marginTop: spacing.lg }, timerLabel: { color: '#D8CFDF', fontSize: 7, fontWeight: '800', letterSpacing: 0.7 }, timerValue: { color: colors.primary, fontSize: 18, fontWeight: '900', marginTop: 3, fontVariant: ['tabular-nums'] },
  endTime: { color: '#F2E9F4', fontSize: 8, fontWeight: '700', marginTop: spacing.sm, textAlign: 'center' },
  previous: { padding: spacing.lg, borderBottomWidth: 1, borderBottomColor: '#D9BD45', backgroundColor: '#FFF9E2' }, previousLabel: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', letterSpacing: 0.6 }, previousName: { color: colors.ink, fontSize: 12, fontWeight: '900', marginTop: 5 }, previousMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  rulesButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  rulesButtonText: { flex: 1, color: colors.brandBlue, fontSize: 9, fontWeight: '800' },
  rulesOverlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.65)' },
  rulesDialog: { width: '100%', maxWidth: 440, padding: spacing.lg, backgroundColor: colors.surface },
  rulesTitle: { color: colors.ink, fontSize: 16, fontWeight: '900' },
  rulesScroll: { marginTop: spacing.md },
  rule: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm, borderBottomWidth: 1, borderBottomColor: '#EEEEEE' },
  ruleNumber: { width: 22, height: 22, textAlign: 'center', textAlignVertical: 'center', color: colors.ink, fontSize: 9, fontWeight: '900', backgroundColor: colors.primary },
  ruleText: { flex: 1, color: colors.text, fontSize: 10, lineHeight: 16 },
  appleNotice: { color: colors.muted, fontSize: 9, lineHeight: 15, fontStyle: 'italic', marginTop: spacing.lg },
  rulesClose: { height: 46, alignItems: 'center', justifyContent: 'center', marginTop: spacing.lg, backgroundColor: colors.brandBlue },
  voteCancel: { alignItems: 'center', paddingVertical: 10, marginTop: 6 }, voteCancelText: { color: colors.muted, fontSize: 11, fontWeight: '800' }, rulesCloseText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  joinButton: { height: 50, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: 0, backgroundColor: colors.primary }, joinDisabled: { opacity: 0.65 }, joinText: { color: colors.ink, fontSize: 10, fontWeight: '900' }, joined: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, margin: spacing.lg, marginBottom: 0, padding: spacing.md, borderWidth: 1, borderColor: '#A7D4C2', backgroundColor: colors.successSoft }, joinedText: { color: colors.success, fontSize: 9, fontWeight: '700' }, error: { margin: spacing.lg, marginBottom: 0, padding: spacing.md, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5' }, errorText: { color: colors.danger, fontSize: 9 }, errorAction: { alignSelf: 'flex-start', marginTop: spacing.sm, paddingVertical: spacing.xs }, errorActionText: { color: colors.brandBlue, fontSize: 10, fontWeight: '800' },
  sectionRow: { flexDirection: 'row', margin: spacing.lg, marginBottom: spacing.sm }, sectionTitle: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: '800' }, sectionMeta: { color: colors.brandBlue, fontSize: 8, fontWeight: '700' }, levelNotice: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFF9E2' }, levelNoticeText: { flex: 1, color: colors.primaryDark, fontSize: 8, fontWeight: '700' },
  card: { minHeight: 118, flexDirection: 'row', alignItems: 'center', marginHorizontal: spacing.lg, marginBottom: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, prizeCard: { borderColor: '#D9BD45' }, rank: { width: 28, alignItems: 'center' }, rankText: { color: colors.primaryDark, fontSize: 16, fontWeight: '900' }, noVehicle: { width: 116, height: 94, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' }, galleryLogo: { width: 116, height: 94, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE', borderRadius: 4, borderWidth: 1, borderColor: '#CADCE5' }, galleryLogoText: { color: colors.brandBlue, fontSize: 32, fontWeight: '900', letterSpacing: 2 }, copy: { flex: 1, marginLeft: spacing.md }, galleryName: { color: colors.ink, fontSize: 10, fontWeight: '900' }, playerName: { color: colors.muted, fontSize: 8, marginTop: 2 }, scoreRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, marginTop: 5 }, voteCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '900' }, prize: { color: colors.primaryDark, fontSize: 7, fontWeight: '900' },
  voteButton: { height: 28, alignItems: 'center', justifyContent: 'center', marginTop: 6, borderWidth: 1, borderColor: colors.brandBlue }, voteDisabled: { borderColor: colors.border }, voteTextDisabled: { color: colors.subtle }, voted: { borderColor: '#A7D4C2', backgroundColor: colors.successSoft }, voteText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' }, votedText: { color: colors.success }, ownLabel: { color: colors.primaryDark, fontSize: 7, fontWeight: '900', marginTop: 7 },
  rewards: { margin: spacing.lg, padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.surface }, rewardsTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' }, reward: { color: colors.text, fontSize: 9, marginTop: spacing.sm }, rewardNote: { color: colors.muted, fontSize: 8, marginTop: spacing.md, fontStyle: 'italic' },
});
