import { ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { useMutation } from 'convex/react';
import { usePathname } from 'expo-router';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { api } from '@/convex/_generated/api';
import { BadgeGlyph } from '@/components/ui/BadgeChip';
import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { colors } from '@/constants/theme';
import { badgeById } from '@/data/badges';
import { profileFrameUnlocks } from '@/data/levels';
import { logBackgroundError } from '@/lib/errors';
import { useSafeRouter } from '@/lib/navigation';
import {
  eligibleFeatureUnlocks,
  GALLERY_CREATION_MIN_LEVEL,
  type FeatureUnlock,
} from '@/shared/featureUnlocks';
import type { ProfileFrame } from '@/types/player';

const INTERRUPTIBLE_ROUTES = ['/purchase/', '/offer/', '/vehicle/repair/', '/vehicle/scrap/'];

type Props = {
  children: ReactNode;
  level: number;
  acknowledged: readonly string[];
  hasGallery: boolean;
  avatarStyle: string;
  unlockedFrames: readonly string[];
  earnedBadges: readonly string[];
};

type UnlockPresentation = {
  id: string;
  level: number;
  title: string;
  description: string;
  kind: 'feature' | 'frame' | 'badge';
  icon?: FeatureUnlock['icon'];
  destination?: FeatureUnlock['destination'];
  frame?: ProfileFrame;
  badgeId?: string;
};

const kindOrder: Record<UnlockPresentation['kind'], number> = { feature: 0, frame: 1, badge: 2 };

function cosmeticUnlocks(level: number, unlockedFrames: readonly string[], earnedBadges: readonly string[]): UnlockPresentation[] {
  const frames = profileFrameUnlocks
    .filter((item) => item.frame !== 'standard' && item.frame !== 'admin' && unlockedFrames.includes(item.frame))
    .map((item) => ({
      id: `frame:${item.frame}`,
      level: item.level,
      title: `${item.label.toLocaleUpperCase('tr-TR')} AÇILDI`,
      description: 'Yeni profil çerçeveni görünüm ayarlarından kullanabilirsin.',
      kind: 'frame' as const,
      frame: item.frame,
    }));
  const badges = earnedBadges.flatMap((badgeId) => {
    const badge = badgeById(badgeId);
    if (!badge || badge.hidden) return [];
    const levelMatch = /^level-(\d+)$/.exec(badgeId);
    return [{
      id: `badge:${badgeId}`,
      level: levelMatch ? Number(levelMatch[1]) : level,
      title: `${badge.label.toLocaleUpperCase('tr-TR')} ROZETİ AÇILDI`,
      description: badge.description,
      kind: 'badge' as const,
      badgeId,
    }];
  });
  return [...frames, ...badges];
}

export function LevelUnlockHost({ children, level, acknowledged = [], hasGallery, avatarStyle, unlockedFrames = [], earnedBadges = [] }: Props) {
  const pathname = usePathname();
  const acknowledge = useMutation(api.players.acknowledgeFeatureUnlocks);
  const skippedGallery = level >= GALLERY_CREATION_MIN_LEVEL && hasGallery && !acknowledged.includes('gallery');
  const stableRoute = !INTERRUPTIBLE_ROUTES.some((route) => pathname.startsWith(route));
  const isHomeRoute = pathname === '/' || pathname === '/index';
  const availableUnlocks = useMemo(() => {
    const features: UnlockPresentation[] = eligibleFeatureUnlocks(level).map((unlock) => ({ ...unlock, kind: 'feature' }));
    return [...features, ...cosmeticUnlocks(level, unlockedFrames, earnedBadges)]
      .sort((a, b) => a.level - b.level || kindOrder[a.kind] - kindOrder[b.kind]);
  }, [earnedBadges, level, unlockedFrames]);
  const pending = availableUnlocks.filter((unlock) =>
    !acknowledged.includes(unlock.id) && !(unlock.id === 'gallery' && hasGallery));
  const nextUnlock: UnlockPresentation | undefined = pending[0];
  const floatingUnlock = nextUnlock?.destination === 'floating-market' || nextUnlock?.destination === 'floating-duel';
  const canPresent = stableRoute && !!nextUnlock && (!floatingUnlock || isHomeRoute);

  useEffect(() => {
    if (!skippedGallery) return;
    void acknowledge({ unlockIds: ['gallery'] }).catch((error) =>
      logBackgroundError('gallery-unlock-acknowledge', error),
    );
  }, [acknowledge, skippedGallery]);

  return (
    <>
      {children}
      {canPresent && nextUnlock ? (
        <LevelUnlockOverlay
          key={`unlock-${nextUnlock.id}`}
          unlock={nextUnlock}
          avatarStyle={avatarStyle}
          onComplete={async () => {
            await acknowledge({ unlockIds: [nextUnlock.id] });
          }}
        />
      ) : null}
    </>
  );
}

function LevelUnlockOverlay({ unlock, avatarStyle, onComplete }: { unlock: UnlockPresentation; avatarStyle: string; onComplete: () => Promise<void> }) {
  const router = useSafeRouter();
  const reducedMotion = useReducedMotion();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const onCompleteRef = useRef(onComplete);
  const routerRef = useRef(router);
  const completionStarted = useRef(false);
  const completionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const reveal = useSharedValue(0);
  const travel = useSharedValue(0);

  const isMarket = unlock.destination === 'floating-market';
  const isDuel = unlock.destination === 'floating-duel';
  const isFloating = isMarket || isDuel;
  const targetX = width - 41 - width / 2;
  const targetY = height - Math.max(insets.bottom, 6) - 115 - height / 2;

  useEffect(() => {
    onCompleteRef.current = onComplete;
    routerRef.current = router;
  }, [onComplete, router]);

  const complete = () => {
    if (completionStarted.current) return;
    completionStarted.current = true;
    if (completionTimer.current) clearTimeout(completionTimer.current);
    setDismissed(true);
    void onCompleteRef.current()
      .then(() => {
        if (unlock.destination === 'profile-gallery') {
          routerRef.current.replace('/(tabs)/profile' as never);
        }
      })
      .catch((error) => logBackgroundError('feature-unlock-acknowledge', error));
  };

  useEffect(() => {
    const reduce = reducedMotion ? ReduceMotion.Always : ReduceMotion.System;
    reveal.set(withTiming(1, {
      duration: reducedMotion ? 180 : 420,
      easing: Easing.bezier(0.23, 1, 0.32, 1),
      reduceMotion: reduce,
    }));
    travel.set(withDelay(reducedMotion ? 650 : 1_450, withTiming(1, {
      duration: reducedMotion ? 220 : 900,
      easing: Easing.bezier(0.77, 0, 0.175, 1),
      reduceMotion: reduce,
    })));

    completionTimer.current = setTimeout(complete, reducedMotion ? 1_050 : 2_500);
    return () => {
      if (completionTimer.current) clearTimeout(completionTimer.current);
    };
  }, [reducedMotion, reveal, travel]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: reveal.get() * (1 - travel.get()),
  }));
  const iconStyle = useAnimatedStyle(() => ({
    opacity: reveal.get(),
    transform: [
      { translateX: isFloating ? targetX * travel.get() : 0 },
      { translateY: isFloating ? targetY * travel.get() : 0 },
      { scale: 0.94 + reveal.get() * 0.06 - travel.get() * (isFloating ? 0.68 : 0.04) },
    ],
  }));
  const copyStyle = useAnimatedStyle(() => ({
    opacity: reveal.get() * (1 - travel.get()),
    transform: [{ translateY: 10 * (1 - reveal.get()) }],
  }));

  if (dismissed) return null;

  return (
    <Pressable onPress={complete} accessibilityRole="button" accessibilityLabel={`${unlock.title}. Geçmek için dokun`} accessibilityViewIsModal style={styles.layer}>
      <Animated.View style={[styles.backdrop, backdropStyle]} />
      <Animated.View style={[styles.orb, iconStyle]}>
        {unlock.kind === 'frame' && unlock.frame ? (
          <PlayerAvatar style={avatarStyle} frame={unlock.frame} size={72} />
        ) : unlock.kind === 'badge' && unlock.badgeId && badgeById(unlock.badgeId) ? (
          <BadgeGlyph badge={badgeById(unlock.badgeId)!} size={50} color={colors.ink} />
        ) : unlock.icon ? (
          <AppIcon name={unlock.icon} size={45} color={colors.ink} />
        ) : null}
        {isMarket ? <Text style={styles.orbLabel}>BORSA</Text> : null}
        {isDuel ? <Text style={styles.orbLabel}>DÜELLO</Text> : null}
        {unlock.kind === 'frame' ? <Text style={styles.orbLabel}>ÇERÇEVE</Text> : null}
        {unlock.kind === 'badge' ? <Text style={styles.orbLabel}>ROZET</Text> : null}
      </Animated.View>
      <Animated.View style={[styles.copy, copyStyle]}>
        <Text accessibilityRole="header" style={styles.title}>{unlock.title}</Text>
        <Text style={styles.description}>{unlock.description}</Text>
        {unlock.destination === 'profile-gallery' ? (
          <Text style={styles.destination}>Galeri kurma alanına yönlendiriliyorsun…</Text>
        ) : null}
        <Text style={styles.skip}>Geçmek için dokun</Text>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  layer: { position: 'absolute', inset: 0, zIndex: 10_000, elevation: 100, alignItems: 'center', justifyContent: 'center' },
  backdrop: { position: 'absolute', inset: 0, backgroundColor: '#071019EE' },
  orb: {
    position: 'absolute', left: '50%', top: '50%', marginLeft: -56, marginTop: -84,
    width: 112, height: 112, borderRadius: 56, alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.surface, borderWidth: 4, borderColor: colors.primary,
    shadowColor: '#000000', shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.35, shadowRadius: 15,
  },
  orbLabel: { color: colors.ink, fontSize: 11, fontWeight: '900', letterSpacing: 1.1, marginTop: 3 },
  copy: { position: 'absolute', top: '57%', left: 24, right: 24, alignItems: 'center' },
  title: { color: colors.surface, fontSize: 27, fontWeight: '900', letterSpacing: 1.1, textAlign: 'center' },
  description: { color: '#D2DFE7', fontSize: 14, lineHeight: 21, fontWeight: '700', textAlign: 'center', marginTop: 8 },
  destination: { color: colors.primary, fontSize: 11, fontWeight: '800', textAlign: 'center', marginTop: 14 },
  skip: { color: '#AEBFC9', fontSize: 12, fontWeight: '700', textAlign: 'center', marginTop: 24 },
});
