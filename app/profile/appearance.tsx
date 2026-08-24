import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { AppIcon } from '@/components/ui/AppIcon';
import { BadgeGlyph } from '@/components/ui/BadgeChip';
import { colors, spacing } from '@/constants/theme';
import { avatarOptions } from '@/data/avatars';
import { profileFrameUnlocks } from '@/data/levels';
import { BADGES, earnedBadgeIds } from '@/data/badges';
import { useSelectAvatarMutation, useSelectBadgeMutation, useSelectFrameMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { useMySpecialVehicles } from '@/hooks/useMarketData';
import type { AvatarStyle, ProfileFrame } from '@/types/player';
import { notifyActionError } from '@/lib/errors';

// Avatar + çerçeve seçim ekranı. Profildeki avatara basınca açılır; seçim anında uygulanır.
export default function AppearanceScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const selectAvatar = useSelectAvatarMutation();
  const selectFrame = useSelectFrameMutation();
  const selectBadge = useSelectBadgeMutation();
  const vehicles = useMySpecialVehicles();

  // Anında geri bildirim için yerel seçim; hata olursa oyuncunun mevcut değerine döner.
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>(player.avatarStyle);
  const [frame, setFrame] = useState<ProfileFrame>(player.profileFrame);
  const [badgeId, setBadgeId] = useState<string | undefined>(player.equippedBadgeId);

  const everChampion = player.garageContestAwards.some((award) => award.rank === 1);
  const earnedBadges = earnedBadgeIds(player.achievements.map((a) => a.id), everChampion, player.temporaryBadgeId, player.role !== 'player');

  const chooseBadge = (id: string) => {
    // Takılıya tekrar dokunmak rozeti kaldırır (boş string).
    const next = badgeId === id ? '' : id;
    const previous = badgeId;
    setBadgeId(next || undefined);
    selectBadge({ badgeId: next }).catch((error) => {
      setBadgeId(previous);
      notifyActionError('Rozet seçilemedi', error);
    });
  };

  const specialAvatarOptions = vehicles
    .filter((vehicle) => vehicle.rarity !== 'standard')
    .map((vehicle) => ({
      id: `vehicle:${vehicle.id}` as AvatarStyle,
      label: vehicle.specialName ?? `${vehicle.brand} ${vehicle.model}`,
      requirement: `${vehicle.brand} ${vehicle.model} sahibi ol`,
    }));
  const availableAvatarOptions = [...avatarOptions, ...specialAvatarOptions].filter(
    (o) => o.id !== 'admin' || player.role !== 'player'
  );

  const chooseAvatar = (id: AvatarStyle) => {
    if (id === avatarStyle) return;
    const previous = avatarStyle;
    setAvatarStyle(id);
    // Yalnızca avatarı değiştirir; ad/kullanıcı adı doğrulamasına takılmaz.
    selectAvatar({ avatarStyle: id }).catch((error) => {
      setAvatarStyle(previous);
      notifyActionError('Avatar seçilemedi', error);
    });
  };

  const chooseFrame = (id: ProfileFrame) => {
    if (id === frame) return;
    const previous = frame;
    setFrame(id);
    selectFrame({ frame: id }).catch((error) => {
      setFrame(previous);
      notifyActionError('Çerçeve seçilemedi', error);
    });
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Avatar ve Çerçeve" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.preview}>
          <PlayerAvatar style={avatarStyle} frame={frame} size={96} />
          <Text style={styles.previewName}>{player.displayName}</Text>
        </View>

        <Text style={styles.sectionTitle}>Avatar</Text>
        <Text style={styles.note}>Avatarlar seviye, galeri ve özel araç başarılarıyla kalıcı olarak açılır.</Text>
        <View style={styles.avatarOptions}>
          {availableAvatarOptions.map((option) => {
            const unlocked = (player.unlockedAvatarStyles ?? ['driver']).includes(option.id);
            return (
              <Pressable
                key={option.id}
                accessibilityRole="button"
                accessibilityLabel={`${option.label}${unlocked ? (avatarStyle === option.id ? ' seçili' : ' seç') : ` kilitli: ${option.requirement}`}`}
                disabled={!unlocked}
                onPress={() => chooseAvatar(option.id)}
                style={[styles.avatarOption, avatarStyle === option.id && styles.avatarOptionSelected, !unlocked && styles.avatarOptionLocked]}
              >
                <View style={!unlocked ? styles.lockedAvatar : undefined}><PlayerAvatar style={option.id} size={48} /></View>
                {!unlocked ? <View style={styles.lockBadge}><AppIcon name="lock" size={12} color={colors.surface} /></View> : null}
                <Text numberOfLines={1} style={[styles.avatarLabel, avatarStyle === option.id && styles.avatarLabelSelected]}>{option.label}</Text>
                <Text numberOfLines={2} style={[styles.avatarRequirement, unlocked && styles.avatarUnlocked]}>{unlocked ? 'AÇIK' : option.requirement}</Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Profil Çerçevesi</Text>
        <View style={styles.frames}>
          {profileFrameUnlocks.filter((u) => u.frame !== 'admin' || player.role !== 'player').map((unlock) => {
            const unlocked = player.unlockedProfileFrames.includes(unlock.frame);
            const selected = frame === unlock.frame;
            return (
              <Pressable
                key={unlock.frame}
                accessibilityRole="button"
                accessibilityLabel={`${unlock.label}${unlocked ? (selected ? ' seçili' : ' seç') : ` Seviye ${unlock.level} kilitli`}`}
                disabled={!unlocked}
                onPress={() => chooseFrame(unlock.frame)}
                style={[styles.frameRow, selected && styles.selectedFrame, !unlocked && styles.lockedFrame]}
              >
                <PlayerAvatar style={avatarStyle} frame={unlock.frame} size={58} />
                <View style={styles.frameCopy}>
                  <Text style={styles.frameTitle}>{unlock.label}</Text>
                  <Text style={styles.frameMeta}>Seviye {unlock.level} itibarıyla açılır</Text>
                </View>
                {selected ? <Text style={styles.selectedText}>KULLANILIYOR</Text> : <AppIcon name={unlocked ? 'right' : 'lock'} size={14} color={unlocked ? colors.brandBlue : colors.subtle} />}
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.sectionTitle}>Rozet</Text>
        <Text style={styles.note}>Kazandığın rozetlerden birini profilinde gösterebilirsin. Takılı rozete tekrar dokunursan kaldırılır.</Text>
        <View style={styles.frames}>
          {BADGES.filter((b) => !b.hidden || (b.id === 'system-admin' && player.role !== 'player')).map((b) => {
            const unlocked = earnedBadges.includes(b.id);
            const selected = badgeId === b.id;
            return (
              <Pressable
                key={b.id}
                accessibilityRole="button"
                accessibilityLabel={`${b.label}${unlocked ? (selected ? ' rozetini kaldır' : ' rozetini tak') : ' kilitli'}`}
                disabled={!unlocked}
                onPress={() => chooseBadge(b.id)}
                style={[styles.frameRow, selected && styles.selectedFrame, !unlocked && styles.lockedFrame]}
              >
                <View style={styles.badgeIcon}><BadgeGlyph badge={b} size={20} /></View>
                <View style={styles.frameCopy}>
                  <Text style={styles.frameTitle}>{b.label}</Text>
                  <Text style={styles.frameMeta}>{unlocked ? 'Açık — takmak için dokun' : b.description}</Text>
                </View>
                {selected ? <Text style={styles.selectedText}>KULLANILIYOR</Text> : <AppIcon name={unlocked ? 'right' : 'lock'} size={14} color={unlocked ? colors.brandBlue : colors.subtle} />}
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  preview: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  previewName: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.lg, marginBottom: spacing.sm },
  note: { color: colors.muted, fontSize: 9, lineHeight: 14, marginBottom: spacing.md },
  avatarOptions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  avatarOption: { position: 'relative', width: '30%', minWidth: 82, minHeight: 94, alignItems: 'center', justifyContent: 'center', paddingVertical: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  avatarOptionSelected: { borderWidth: 2, borderColor: colors.brandBlue, backgroundColor: '#EDF7FB' },
  avatarOptionLocked: { backgroundColor: '#F1F1F1' },
  lockedAvatar: { opacity: 0.28 },
  lockBadge: { position: 'absolute', top: 24, width: 25, height: 25, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.ink },
  avatarLabel: { color: colors.muted, fontSize: 8, fontWeight: '700', marginTop: 5 },
  avatarLabelSelected: { color: colors.brandBlue },
  avatarRequirement: { color: colors.danger, fontSize: 6, fontWeight: '800', marginTop: 3, textAlign: 'center' },
  avatarUnlocked: { color: colors.success },
  frames: { gap: spacing.sm },
  frameRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  selectedFrame: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  lockedFrame: { opacity: 0.55 },
  frameCopy: { flex: 1, marginLeft: spacing.md },
  frameTitle: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  frameMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  selectedText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  badgeIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFF4D6', borderWidth: 1, borderColor: '#E4C766' },
  badgeIconText: { fontSize: 20 },
});
