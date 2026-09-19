import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { useActiveAnnouncements, useAnnouncementMutations } from '@/hooks/api';

// Ana sayfanın en üstündeki duyuru / yol haritası oylaması.
// Anket varsayılan olarak KAPALI kompakt şerittir; oy vermemişlerde açık başlar
// (oylamaya teşvik), oy vermişlerde kapalı. Tek oy hakkı — onaylı, sonra değişmez.
export function AnnouncementBanner({ enabled = true }: { enabled?: boolean }) {
  const announcements = useActiveAnnouncements(enabled);
  const { voteAnnouncement } = useAnnouncementMutations();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState<string[]>([]);
  const [expandedOverride, setExpandedOverride] = useState<Record<string, boolean>>({});

  const visible = announcements.filter((item) => !dismissed.includes(item.id));
  if (visible.length === 0) return null;

  const setExpanded = (id: string, value: boolean) =>
    setExpandedOverride((current) => ({ ...current, [id]: value }));

  const castVote = (announcementId: string, optionIndex: number) => {
    if (busyId) return;
    setBusyId(announcementId);
    voteAnnouncement({ announcementId: announcementId as never, optionIndex })
      .catch(() => undefined)
      .finally(() => setBusyId(null));
    setExpanded(announcementId, false); // oy sonrası kapan
  };

  const confirmVote = (id: string, index: number, option: string, alreadyVoted: boolean) => {
    if (alreadyVoted || busyId) return; // tek oy — değiştirilemez
    Alert.alert(
      'Oy onayı',
      `"${option}" için oy vermek istediğine emin misin? Tek oy hakkın var, sonradan değiştiremezsin.`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Evet, oyla', onPress: () => castVote(id, index) },
      ],
    );
  };

  return (
    <View style={styles.wrap}>
      {visible.map((item) => {
        const isPoll = item.kind === 'poll';
        const total = item.totalVotes || 0;
        const voted = item.myVote !== undefined;
        const expanded = expandedOverride[item.id] ?? (isPoll ? !voted : true);

        // Anket + kapalı → kompakt şerit (tıklayınca büyür).
        if (isPoll && !expanded) {
          return (
            <Pressable
              key={item.id}
              accessibilityLabel="Oylamayı aç"
              onPress={() => setExpanded(item.id, true)}
              style={styles.collapsed}
            >
              <View style={[styles.badge, styles.badgePoll]}>
                <AppIcon name="rare" size={12} color={colors.ink} />
                <Text style={styles.badgeText}>OYLAMA</Text>
              </View>
              <Text style={styles.collapsedTitle} numberOfLines={1}>{item.title}</Text>
              <Text style={styles.collapsedHint}>{voted ? 'Oyladın' : `${total} oy`}</Text>
              <AppIcon name="down" size={14} color={colors.brandBlue} />
            </Pressable>
          );
        }

        return (
          <View key={item.id} style={[styles.card, isPoll && styles.cardPoll]}>
            <View style={styles.header}>
              <Pressable
                accessibilityLabel={isPoll ? 'Oylamayı küçült' : 'Duyuru'}
                disabled={!isPoll}
                onPress={() => setExpanded(item.id, false)}
                style={[styles.badge, isPoll && styles.badgePoll]}
              >
                <AppIcon name={isPoll ? 'rare' : 'bell'} size={13} color={colors.ink} />
                <Text style={styles.badgeText}>{isPoll ? 'OYLAMA · KÜÇÜLT' : 'DUYURU'}</Text>
              </Pressable>
              <Pressable
                accessibilityLabel={isPoll ? 'Oylamayı küçült' : 'Duyuruyu gizle'}
                hitSlop={10}
                onPress={() =>
                  isPoll
                    ? setExpanded(item.id, false) // anket: kapatınca küçülür (kompakt şeride döner)
                    : setDismissed((current) => [...current, item.id])
                }
                style={styles.dismiss}
              >
                <AppIcon name="close" size={13} color={colors.subtle} />
              </Pressable>
            </View>

            <Text style={styles.title}>{item.title}</Text>
            <Text style={styles.body}>{item.body}</Text>

            {isPoll ? (
              <View style={styles.options}>
                {item.options.map((option, index) => {
                  const count = item.counts[index] ?? 0;
                  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                  const mine = item.myVote === index;
                  return (
                    <Pressable
                      key={option}
                      accessibilityLabel={`${option} seçeneğine oy ver`}
                      disabled={busyId === item.id || voted}
                      onPress={() => confirmVote(item.id, index, option, voted)}
                      style={[styles.option, mine && styles.optionMine]}
                    >
                      <View style={[styles.optionFill, { width: `${pct}%` as `${number}%` }, mine && styles.optionFillMine]} />
                      <View style={styles.optionRow}>
                        <View style={[styles.radio, mine && styles.radioOn]}>
                          {mine ? <AppIcon name="verified" size={11} color={colors.surface} /> : null}
                        </View>
                        <Text style={[styles.optionText, mine && styles.optionTextMine]} numberOfLines={2}>{option}</Text>
                        <Text style={styles.optionCount}>{count} oy</Text>
                        <Text style={styles.optionPct}>{pct}%</Text>
                      </View>
                    </Pressable>
                  );
                })}
                <Text style={styles.footer}>
                  {total} oy · {voted ? 'Tek oy hakkını kullandın' : 'Bir seçeneğe dokun, onayla'}
                </Text>
              </View>
            ) : (
              <Text style={styles.footer}>{item.createdByName}</Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginHorizontal: spacing.lg, marginTop: spacing.md, gap: spacing.sm },
  collapsed: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F4FAFC' },
  collapsedTitle: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '800' },
  collapsedHint: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
  card: { padding: spacing.md, borderWidth: 1, borderColor: '#D9BD45', backgroundColor: '#FFFDF4' },
  cardPoll: { borderColor: colors.brandBlue, backgroundColor: '#F4FAFC' },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, backgroundColor: colors.primary },
  badgePoll: { backgroundColor: '#BFE3F0' },
  badgeText: { color: colors.ink, fontSize: 7, fontWeight: '900', letterSpacing: 0.7 },
  dismiss: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.ink, fontSize: 13, fontWeight: '900', marginTop: spacing.sm },
  body: { color: colors.muted, fontSize: 10, lineHeight: 15, marginTop: 4 },
  options: { marginTop: spacing.md, gap: 6 },
  option: { position: 'relative', minHeight: 40, justifyContent: 'center', overflow: 'hidden', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  optionMine: { borderColor: colors.brandBlue },
  optionFill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: '#E4EFF4' },
  optionFillMine: { backgroundColor: '#CFE6EF' },
  optionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.sm },
  radio: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, borderColor: colors.subtle, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface },
  radioOn: { borderColor: colors.brandBlue, backgroundColor: colors.brandBlue },
  optionText: { flex: 1, color: colors.text, fontSize: 10, fontWeight: '700' },
  optionTextMine: { color: colors.brandBlue, fontWeight: '900' },
  optionCount: { color: colors.muted, fontSize: 9, fontWeight: '800' },
  optionPct: { color: colors.ink, fontSize: 10, fontWeight: '900', minWidth: 34, textAlign: 'right' },
  footer: { color: colors.subtle, fontSize: 8, marginTop: spacing.sm },
});
