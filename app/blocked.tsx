import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { useMyBlockedPlayers, useToggleBlockMutation } from '@/hooks/api';
import { notifyActionError } from '@/lib/errors';

export default function BlockedPlayersScreen() {
  const router = useSafeRouter();
  const { items, isLoading, canLoadMore, loadMore } = useMyBlockedPlayers();
  const toggleBlock = useToggleBlockMutation();
  const [busyId, setBusyId] = useState<string | null>(null);

  const unblock = async (playerId: string) => {
    if (busyId) return;
    setBusyId(playerId);
    try {
      await toggleBlock({ targetPlayerId: playerId as any });
    } catch (error) {
      notifyActionError('Engel kaldırılamadı', error);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Engellenenler" compact onBack={() => router.back()} />
      {isLoading ? (
        <ScreenState kind="loading" title="Engellenenler yükleniyor" />
      ) : (
        <FlatList
          data={items}
          onEndReached={() => { if (canLoadMore) loadMore(); }}
          onEndReachedThreshold={0.5}
          keyExtractor={(player) => player.id}
          contentContainerStyle={styles.content}
          renderItem={({ item: player }) => (
            <View style={styles.person}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`${player.displayName} profilini aç`}
                onPress={() => router.push(`/player/${player.id}`)}
                style={styles.personMain}
              >
                <PlayerAvatar style={player.avatarStyle} frame={player.profileFrame} size={46} />
                <View style={styles.copy}>
                  <Text style={styles.name}>{player.displayName}</Text>
                  <Text style={styles.username}>@{player.username} · {player.city}</Text>
                  <Text style={styles.meta}>
                    Seviye {player.level}
                    {player.galleryName ? ` · ${player.galleryName}` : ''}
                  </Text>
                </View>
              </Pressable>
              <Pressable
                accessibilityLabel={`${player.displayName} engelini kaldır`}
                disabled={busyId === player.id}
                onPress={() => unblock(player.id)}
                style={[styles.unblock, busyId === player.id && styles.unblockBusy]}
              >
                <AppIcon name="verified" size={14} color={colors.brandBlue} />
                <Text style={styles.unblockText}>Kaldır</Text>
              </Pressable>
            </View>
          )}
          ListHeaderComponent={
            items.length > 0 ? (
              <View style={styles.notice}>
                <AppIcon name="shield" size={16} color={colors.brandBlue} />
                <Text style={styles.noticeText}>
                  Engellediğin oyuncuların içeriği ve etkileşimleri iki yönlü gizlenir. Engeli
                  kaldırınca yeniden görünür olur.
                </Text>
              </View>
            ) : null
          }
          ListEmptyComponent={
            <ScreenState kind="empty" compact icon="shield" title="Engellediğin oyuncu yok" />
          }
        />
      )}
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  notice: {
    flexDirection: 'row',
    gap: spacing.sm,
    alignItems: 'center',
    padding: spacing.md,
    marginBottom: spacing.sm,
    borderWidth: 1,
    borderColor: '#CADCE5',
    borderRadius: radius.md,
    backgroundColor: '#F4F8FA',
  },
  noticeText: { flex: 1, color: colors.muted, fontSize: 9, lineHeight: 14 },
  person: {
    minHeight: 74,
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  personMain: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  copy: { flex: 1, marginLeft: spacing.md, paddingRight: spacing.sm },
  name: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  username: { marginTop: 3, color: colors.muted, fontSize: 8 },
  meta: { marginTop: 5, color: colors.brandBlue, fontSize: 8, fontWeight: '700' },
  unblock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: spacing.md,
    height: 38,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: colors.brandBlue,
    backgroundColor: '#EAF2F8',
  },
  unblockBusy: { opacity: 0.5 },
  unblockText: { color: colors.brandBlue, fontSize: 10, fontWeight: '800' },
});
