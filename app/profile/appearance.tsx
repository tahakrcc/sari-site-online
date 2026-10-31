import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { MarketHeader } from '@/components/ui/MarketHeader';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { AppIcon } from '@/components/ui/AppIcon';
import { BadgeGlyph } from '@/components/ui/BadgeChip';
import { BADGE_ART, BADGE_RARITIES } from '@/data/badgeVisuals';
import { colors, spacing } from '@/constants/theme';
import { avatarOptions } from '@/data/avatars';
import { profileFrameUnlocks } from '@/data/levels';
import { BADGES, earnedBadgeIds } from '@/data/badges';
import { useSelectAvatarMutation, useSelectBadgeMutation, useSelectFrameMutation } from '@/hooks/api';
import { usePlayerStore } from '@/store/player';
import { useMySpecialVehicles } from '@/hooks/useMarketData';
import type { AvatarStyle, ProfileFrame } from '@/types/player';
import { notifyActionError } from '@/lib/errors';
import { isFemaleAvatar, mergeAvatarUnlocks } from '@/lib/avatarProgression';

// Avatar + çerçeve seçim ekranı. Profildeki avatara basınca açılır; seçim anında uygulanır.
export default function AppearanceScreen() {
  const router = useSafeRouter();
  const player = usePlayerStore((state) => state.player);
  const selectAvatar = useSelectAvatarMutation();
  const selectFrame = useSelectFrameMutation();
  const selectBadge = useSelectBadgeMutation();
  const vehicles = useMySpecialVehicles();

  // Anında geri bildirim için yerel seçim; hata olursa oyuncunun mevcut değerine döner.
  const [avatarStyle, setAvatarStyle] = useState<AvatarStyle>(player.avatarStyle);
  const [avatarGender, setAvatarGender] = useState<'male' | 'female'>(() => isFemaleAvatar(player.avatarStyle) ? 'female' : 'male');
  const [frame, setFrame] = useState<ProfileFrame>(player.profileFrame);
  const [badgeId, setBadgeId] = useState<string | undefined>(player.equippedBadgeId);
  const [framesOpen, setFramesOpen] = useState(false);
  const [badgesOpen, setBadgesOpen] = useState(false);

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
  const characterAvatarOptions = avatarOptions.filter((option) => option.gender === avatarGender);
  const extraAvatarOptions = [
    ...avatarOptions.filter((option) => option.gender === 'special' && (option.id !== 'admin' || player.role !== 'player')),
    ...specialAvatarOptions,
  ];
  const unlockedAvatarStyles = mergeAvatarUnlocks(player.unlockedAvatarStyles ?? ['driver']);
  const selectedFrameLabel = profileFrameUnlocks.find((item) => item.frame === frame)?.label ?? 'Çerçevesiz';
  const selectedBadgeLabel = BADGES.find((item) => item.id === badgeId)?.label ?? 'Rozet takılı değil';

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
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Avatar ve Çerçeve" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.preview}>
          <PlayerAvatar style={avatarStyle} frame={frame} size={96} />
          <Text style={styles.previewName}>{player.displayName}</Text>
        </View>

        <Text style={styles.sectionTitle}>Avatar</Text>
        <Text style={styles.note}>Bir rol açıldığında erkek ve kadın avatarı birlikte açılır. İstediğin görünümü seçebilirsin.</Text>
        <View accessibilityRole="tablist" style={styles.genderTabs}>
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: avatarGender === 'male' }} onPress={() => setAvatarGender('male')} style={[styles.genderTab, avatarGender === 'male' && styles.genderTabActive]}>
            <Text style={[styles.genderTabText, avatarGender === 'male' && styles.genderTabTextActive]}>Erkek</Text>
          </Pressable>
          <Pressable accessibilityRole="tab" accessibilityState={{ selected: avatarGender === 'female' }} onPress={() => setAvatarGender('female')} style={[styles.genderTab, avatarGender === 'female' && styles.genderTabActive]}>
            <Text style={[styles.genderTabText, avatarGender === 'female' && styles.genderTabTextActive]}>Kadın</Text>
          </Pressable>
        </View>
        <View style={styles.avatarOptions}>
          {characterAvatarOptions.map((option) => {
            const unlocked = unlockedAvatarStyles.includes(option.id);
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

        {extraAvatarOptions.length ? <>
          <Text style={styles.sectionTitle}>Özel Avatarlar</Text>
          <Text style={styles.note}>Yönetici ve özel araç avatarları karakter seçiminden ayrı tutulur.</Text>
          <View style={styles.avatarOptions}>
            {extraAvatarOptions.map((option) => {
              const unlocked = unlockedAvatarStyles.includes(option.id);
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
        </> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: framesOpen }}
          accessibilityLabel={`Profil çerçevelerini ${framesOpen ? 'kapat' : 'aç'}`}
          onPress={() => setFramesOpen((open) => !open)}
          style={({ pressed }) => [styles.collapseHeader, pressed && styles.collapseHeaderPressed]}
        >
          <View style={styles.collapseCopy}>
            <Text style={styles.collapseTitle}>Profil Çerçevesi</Text>
            <Text style={styles.collapseMeta}>Seçili: {selectedFrameLabel}</Text>
          </View>
          <AppIcon name={framesOpen ? 'up' : 'down'} size={18} color={colors.brandBlue} />
        </Pressable>
        {framesOpen ? <View style={styles.frames}>
          {profileFrameUnlocks.filter((u) => u.frame !== 'admin' || player.role !== 'player').map((unlock) => {
            const unlocked = player.unlockedProfileFrames.includes(unlock.frame);
            const selected = frame === unlock.frame;
            return (
              <Pressable
                key={unlock.frame}
                accessibilityRole="button"
                accessibilityLabel={`${unlock.label}${
                  unlocked
                    ? selected
                      ? ' seçili'
                      : ' seç'
                    : unlock.requiresGallery
                      ? ` kilitli: galeri sahibi ol ve Seviye ${unlock.level}'e ulaş`
                      : unlock.frame === 'album-collector'
                        ? ' kilitli: Cilt 1 albümünü tamamla'
                      : unlock.frame === 'album-collector-v2'
                        ? ' kilitli: Cilt 2 albümünü tamamla'
                      : unlock.frame === 'album-collector-v3'
                        ? ' kilitli: Cilt 3 albümünü tamamla'
                      : unlock.frame === 'bp-season-one'
                        ? ' kilitli: BP 30. seviye ödülü'
                      : ` Seviye ${unlock.level} kilitli`
                }`}
                disabled={!unlocked}
                onPress={() => chooseFrame(unlock.frame)}
                style={[styles.frameRow, selected && styles.selectedFrame, !unlocked && styles.lockedFrame]}
              >
                <PlayerAvatar style={avatarStyle} frame={unlock.frame} size={58} />
                <View style={styles.frameCopy}>
                  <Text style={styles.frameTitle}>{unlock.label}</Text>
                  <Text style={styles.frameMeta}>{unlock.frame === 'album-collector' ? 'Cilt 1 tamamlanınca açılır' : unlock.frame === 'album-collector-v2' ? 'Cilt 2 tamamlanınca açılır' : unlock.frame === 'album-collector-v3' ? 'Cilt 3 tamamlanınca açılır' : unlock.frame === 'bp-season-one' ? 'Battle Pass 30. seviye ödülü' : unlock.requiresGallery ? `Galeri sahibi ol · Seviye ${unlock.level}` : `Seviye ${unlock.level} itibarıyla açılır`}</Text>
                </View>
                {selected ? <Text style={styles.selectedText}>KULLANILIYOR</Text> : <AppIcon name={unlocked ? 'right' : 'lock'} size={14} color={unlocked ? colors.brandBlue : colors.subtle} />}
              </Pressable>
            );
          })}
        </View> : null}

        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: badgesOpen }}
          accessibilityLabel={`Rozetleri ${badgesOpen ? 'kapat' : 'aç'}`}
          onPress={() => setBadgesOpen((open) => !open)}
          style={({ pressed }) => [styles.collapseHeader, pressed && styles.collapseHeaderPressed]}
        >
          <View style={styles.collapseCopy}>
            <Text style={styles.collapseTitle}>Rozet</Text>
            <Text style={styles.collapseMeta}>Seçili: {selectedBadgeLabel}</Text>
          </View>
          <AppIcon name={badgesOpen ? 'up' : 'down'} size={18} color={colors.brandBlue} />
        </Pressable>
        {badgesOpen ? <>
          <Text style={[styles.note, styles.collapseNote]}>Kazandığın rozetlerden birini profilinde gösterebilirsin. Takılı rozete tekrar dokunursan kaldırılır.</Text>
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
                style={[styles.frameRow, styles.badgeRow, selected && styles.selectedFrame, !unlocked && styles.lockedFrame]}
              >
                <View style={styles.badgeIcon}><BadgeGlyph badge={b} size={64} /></View>
                <View style={styles.frameCopy}>
                  <Text style={styles.frameTitle}>{b.label}</Text>
                  <Text style={styles.frameMeta}>{BADGE_RARITIES[BADGE_ART[b.id]?.rarity ?? 'common'].label} · {unlocked ? 'Açık — takmak için dokun' : b.description}</Text>
                </View>
                {selected ? <Text style={styles.selectedText}>KULLANILIYOR</Text> : <AppIcon name={unlocked ? 'right' : 'lock'} size={14} color={unlocked ? colors.brandBlue : colors.subtle} />}
              </Pressable>
            );
          })}
          </View>
        </> : null}
      </ScrollView>
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, paddingBottom: spacing.xxxl },
  preview: { alignItems: 'center', justifyContent: 'center', marginBottom: spacing.md },
  previewName: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: spacing.lg, marginBottom: spacing.sm },
  note: { color: colors.muted, fontSize: 9, lineHeight: 14, marginBottom: spacing.md },
  genderTabs: { flexDirection: 'row', padding: 3, marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#EDEDED' },
  genderTab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  genderTabActive: { backgroundColor: colors.ink },
  genderTabText: { color: colors.muted, fontSize: 11, fontWeight: '800' },
  genderTabTextActive: { color: colors.primary },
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
  collapseHeader: { minHeight: 62, marginTop: spacing.lg, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  collapseHeaderPressed: { opacity: 0.72 },
  collapseCopy: { flex: 1 },
  collapseTitle: { color: colors.ink, fontSize: 13, fontWeight: '900' },
  collapseMeta: { color: colors.muted, fontSize: 8, fontWeight: '700', marginTop: 4 },
  collapseNote: { marginTop: spacing.sm },
  frames: { gap: spacing.sm, marginTop: spacing.sm },
  frameRow: { minHeight: 66, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  badgeRow: { minHeight: 84, paddingVertical: spacing.sm },
  selectedFrame: { borderColor: colors.brandBlue, backgroundColor: '#F4F8FA' },
  lockedFrame: { opacity: 0.55 },
  frameCopy: { flex: 1, marginLeft: spacing.md },
  frameTitle: { color: colors.ink, fontSize: 10, fontWeight: '700' },
  frameMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  selectedText: { color: colors.brandBlue, fontSize: 7, fontWeight: '900' },
  badgeIcon: { width: 68, height: 68, alignItems: 'center', justifyContent: 'center' },
});
