import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { avatarOptions } from '@/data/avatars';
import { profileFrameUnlocks } from '@/data/levels';
import { useSelectAvatarMutation, useSelectFrameMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { useAllVehicles } from '@/hooks/useMarketData';
import type { AvatarStyle, ProfileFrame } from '@/types/player';
import { notifyActionError } from '@/lib/errors';

// Avatar + çerçeve seçim ekranı. Profildeki avatara basınca açılır; seçim anında uygulanır.
export default function AppearanceScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const selectAvatar = useSelectAvatarMutation();
  const selectFrame = useSelectFrameMutation();
  const vehicles = useAllVehicles();

  // Anında geri bildirim için yerel seçim; hata olursa oyuncunun mevcut değerine döner.
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>(player.avatarStyle);
  const [frame, setFrame] = useState<ProfileFrame>(player.profileFrame);

  const specialAvatarOptions = vehicles
    .filter((vehicle) => vehicle.rarity !== 'standard')
    .map((vehicle) => ({
      id: `vehicle:${vehicle.id}` as AvatarStyle,
      label: vehicle.specialName ?? `${vehicle.brand} ${vehicle.model}`,
      requirement: `${vehicle.brand} ${vehicle.model} sahibi ol`,
    }));
  const availableAvatarOptions = [...avatarOptions, ...specialAvatarOptions];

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
          {profileFrameUnlocks.map((unlock) => {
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
});
