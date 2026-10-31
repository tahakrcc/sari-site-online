import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { useActiveAnnouncements } from '@/hooks/api/useAnnouncements';
import { AppModal } from '@/components/ui/AppModal';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { colors } from '@/constants/theme';

type Activity = 'poll' | 'quiz' | 'duel';

function istanbulDay() {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export function ActivityNudge({ enabled, playerId, scrolledAway, quizPending, duelPending, onOpenPoll, onOpenQuiz, onOpenDuel }: {
  enabled: boolean;
  playerId: string;
  scrolledAway: boolean;
  quizPending: boolean;
  duelPending: boolean;
  onOpenPoll: () => void;
  onOpenQuiz: () => void;
  onOpenDuel: () => void;
}) {
  const announcements = useActiveAnnouncements(enabled);
  const pollPending = announcements.some(item => item.kind === 'poll' && item.myVote === undefined);
  const activity: Activity | null = pollPending ? 'poll' : quizPending ? 'quiz' : duelPending ? 'duel' : null;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!enabled || !playerId || !scrolledAway || !activity) { setVisible(false); return; }
    let cancelled = false;
    const key = `activity-nudge:${playerId}:${istanbulDay()}`;
    const timer = setTimeout(() => {
      void AsyncStorage.getItem(key).then(seen => {
        if (cancelled || seen) return;
        setVisible(true);
        void AsyncStorage.setItem(key, activity).catch(() => undefined);
      }).catch(() => undefined);
    }, 45_000);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [enabled, playerId, scrolledAway, activity]);

  const close = () => setVisible(false);
  const open = () => {
    close();
    if (activity === 'poll') onOpenPoll();
    else if (activity === 'quiz') onOpenQuiz();
    else if (activity === 'duel') onOpenDuel();
  };
  const copy = activity === 'poll'
    ? { title: 'Oylamaya katıl', body: 'Oyunu geliştirmek için fikrini paylaşabilirsin.', action: 'Oylamaya git' }
    : activity === 'quiz'
      ? { title: 'Araç Bil seni bekliyor', body: 'Bugünkü araç sorularına göz atabilirsin.', action: 'Araç Bil’i aç' }
      : { title: 'Günlük Düello başladı', body: 'Araçları karşılaştırıp oy verebilirsin.', action: 'Düelloya git' };

  return <AppModal visible={visible && enabled && !!activity} transparent animationType="fade" onRequestClose={close}>
    <View style={styles.backdrop}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>OYUNDA ŞİMDİ</Text>
        <Text style={styles.title}>{copy.title}</Text>
        <Text style={styles.body}>{copy.body}</Text>
        <Pressable accessibilityRole="button" onPress={open} style={styles.action}><Text style={styles.actionText}>{copy.action}</Text></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Hatırlatmayı kapat" onPress={close} style={styles.dismiss}><Text style={styles.dismissText}>Şimdi değil</Text></Pressable>
      </View>
    </View>
  </AppModal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: 'rgba(0,0,0,0.58)' },
  card: { width: '100%', maxWidth: 420, alignSelf: 'center', backgroundColor: colors.surface, borderRadius: 18, padding: 24 },
  eyebrow: { color: colors.brandBlue, fontSize: 11, fontWeight: '900', letterSpacing: 1 },
  title: { color: colors.ink, fontSize: 24, fontWeight: '900', marginTop: 12 },
  body: { color: colors.muted, fontSize: 15, lineHeight: 22, marginTop: 8, marginBottom: 22 },
  action: { minHeight: 48, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.primary, borderRadius: 10 },
  actionText: { color: colors.ink, fontSize: 15, fontWeight: '900' },
  dismiss: { minHeight: 44, justifyContent: 'center', alignItems: 'center', marginTop: 8 },
  dismissText: { color: colors.muted, fontSize: 14, fontWeight: '700' },
});
