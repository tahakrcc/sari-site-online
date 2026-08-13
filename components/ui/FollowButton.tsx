import { StyleSheet, Text, Pressable } from 'react-native';
import { useMutation, useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { colors } from '@/constants/theme';
import { api } from '@/convex/_generated/api';

// İlan sahibinin yanında takip et / takip ediliyor rozeti. Sistem hesabı veya
// kendi ilanında görünmez.
export function FollowButton({ playerId }: { playerId?: string }) {
  const valid = Boolean(playerId && playerId !== 'system-market');
  const profile = useQuery(api.players.publicProfile, valid ? { playerId: playerId as any } : 'skip');
  const toggleFollow = useMutation(api.players.toggleFollow);
  if (!valid || !profile || profile.isSelf) return null;
  const following = profile.isFollowing;
  return (
    <Pressable
      accessibilityLabel={following ? 'Takibi bırak' : 'Takip et'}
      onPress={() => { toggleFollow({ targetPlayerId: playerId as any }).catch(() => {}); }}
      style={[styles.button, following && styles.followingButton]}>
      <AppIcon name={following ? 'verified' : 'add'} size={13} color={following ? colors.brandBlue : colors.surface} />
      <Text style={[styles.text, following && styles.followingText]}>{following ? 'Takip Ediliyor' : 'Takip Et'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, backgroundColor: colors.brandBlue },
  followingButton: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.brandBlue },
  text: { color: colors.surface, fontSize: 8, fontWeight: '900' },
  followingText: { color: colors.brandBlue },
});
