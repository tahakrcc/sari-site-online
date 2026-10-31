import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { BadgeGlyph } from '@/components/ui/BadgeChip';
import { PlayerAvatar } from '@/components/ui/PlayerAvatar';
import { badgeById } from '@/data/badges';

type Milestone = { percent: number; count: number; earned: boolean };

const TIER: Record<number, { name: string; color: string; shine: string; numeral: string }> = {
  25: { name: 'Bronz Albüm', color: '#9B6540', shine: '#E8B985', numeral: 'I' },
  50: { name: 'Gümüş Albüm', color: '#71838B', shine: '#DDE7E7', numeral: 'II' },
  75: { name: 'Altın Albüm', color: '#B8821C', shine: '#F8DB79', numeral: 'III' },
  100: { name: 'Albüm Ustası', color: '#9C6612', shine: '#FFE99B', numeral: '✦' },
};

function RewardSeal({ percent }: { percent: number }) {
  const tier = TIER[percent];
  return <View style={styles.sealWrap}>
    <View style={[styles.ribbonLeft, { backgroundColor: tier.color }]} />
    <View style={[styles.ribbonRight, { backgroundColor: tier.color }]} />
    <View style={[styles.sealOuter, { backgroundColor: tier.color, borderColor: tier.shine }]}>
      <View style={[styles.sealInner, { borderColor: tier.shine }]}><Text style={[styles.sealGlyph, { color: tier.shine }]}>{tier.numeral}</Text></View>
    </View>
  </View>;
}

export function AlbumMilestoneBar({ completed, total, milestones, avatarStyle, volume = 1 }: {
  completed: number;
  total: number;
  milestones: Milestone[];
  avatarStyle?: string;
  volume?: 1 | 2 | 3;
}) {
  const [width, setWidth] = useState(0);
  const [selected, setSelected] = useState<number | null>(null);
  const progress = total ? Math.min(100, completed / total * 100) : 0;
  const active = milestones.find(item => item.percent === selected);
  const milestoneBadge = active ? badgeById(active.percent === 100 ? `album-road-v${volume}` : `album-road-v${volume}-${active.percent}`) : undefined;
  const popupWidth = Math.min(224, width);
  const popupLeft = active ? Math.max(0, Math.min(width - popupWidth, width * active.percent / 100 - popupWidth / 2)) : 0;

  return <View style={styles.container} onLayout={event => setWidth(event.nativeEvent.layout.width)}>
    <View style={styles.track}><View style={[styles.fill, { width: `${progress}%` }]} /></View>
    {width > 0 && milestones.map(item => {
      const x = width * item.percent / 100;
      return <Pressable
        key={item.percent}
        accessibilityRole="button"
        accessibilityLabel={`Yüzde ${item.percent}: ${TIER[item.percent].name}. ${item.earned ? 'Kazanıldı' : `${item.count} fotoğraf gerekli`}`}
        onPress={() => setSelected(current => current === item.percent ? null : item.percent)}
        style={[styles.marker, { left: x - 22 }]}
      >
        <View style={[styles.pin, { borderColor: TIER[item.percent].color }, item.earned && { backgroundColor: TIER[item.percent].color }]}><Text style={[styles.pinText, { color: item.earned ? TIER[item.percent].shine : TIER[item.percent].color }]}>{item.earned ? '✓' : TIER[item.percent].numeral}</Text></View>
        <Text style={[styles.percent, item.earned && styles.percentEarned]}>{item.percent}%</Text>
      </Pressable>;
    })}
    <Text style={styles.current}>{Math.round(progress)}%</Text>
    {active && width > 0 ? <View style={[styles.popup, { width: popupWidth, left: popupLeft }]}>
      <View style={styles.popupTop}><Text style={styles.popupPercent}>%{active.percent}</Text><Text style={styles.popupState}>{active.earned ? '✓ KAZANILDI' : '◆ KİLİTLİ'}</Text></View>
      <View style={styles.showcase}>
        <View style={styles.showcaseItem}>
          {milestoneBadge
            ? <BadgeGlyph badge={milestoneBadge} size={72} />
            : <RewardSeal percent={active.percent} />}
          <Text style={styles.rewardName}>Cilt {volume} · {TIER[active.percent].name}</Text>
        </View>
        {active.percent === 100 ? <View style={styles.showcaseItem}>
          <PlayerAvatar style={avatarStyle} frame={volume === 1 ? 'album-collector' : volume === 2 ? 'album-collector-v2' : 'album-collector-v3'} size={68} />
          <Text style={styles.rewardName}>Koleksiyoncu çerçevesi</Text>
        </View> : null}
      </View>
      {!active.earned ? <View style={styles.remaining}><View style={styles.remainingTrack}><View style={[styles.remainingFill, { width: `${Math.min(100, completed / active.count * 100)}%` }]} /></View><Text style={styles.remainingCount}>{completed}/{active.count}</Text></View> : null}
    </View> : null}
  </View>;
}

const styles = StyleSheet.create({
  container: { height: 77, marginTop: 27, marginHorizontal: 22 },
  track: { height: 9, borderRadius: 9, backgroundColor: '#C8B89B', overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: '#B78A32', borderRadius: 9 },
  marker: { position: 'absolute', top: -9, width: 44, alignItems: 'center', minHeight: 53 },
  pin: { width: 27, height: 27, borderRadius: 14, backgroundColor: '#EEE2CB', borderWidth: 2, borderColor: '#B79D6E', alignItems: 'center', justifyContent: 'center' },
  pinText: { fontSize: 13, color: '#977B4B', lineHeight: 17 },
  percent: { marginTop: 4, fontSize: 11, color: '#756B5D', fontWeight: '700' },
  percentEarned: { color: '#8A6117' },
  current: { position: 'absolute', top: 49, alignSelf: 'center', fontSize: 12, color: '#775D38', fontWeight: '800' },
  popup: { position: 'absolute', bottom: 89, zIndex: 2, backgroundColor: '#FFF9EB', borderColor: '#B7904B', borderWidth: 1, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 10, shadowColor: '#382B1D', shadowOpacity: 0.24, shadowRadius: 9, elevation: 8 },
  popupTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#E5D4B2', paddingBottom: 5 },
  popupPercent: { color: '#745225', fontSize: 13, fontWeight: '900' },
  popupState: { color: '#92754D', fontSize: 8, fontWeight: '800', letterSpacing: 1 },
  showcase: { flexDirection: 'row', justifyContent: 'center', gap: 8, paddingTop: 11 },
  showcaseItem: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', minWidth: 0 },
  rewardName: { color: '#4C3B26', fontSize: 10, fontWeight: '800', textAlign: 'center', marginTop: 7, minHeight: 26 },
  sealWrap: { width: 58, height: 66, alignItems: 'center', justifyContent: 'flex-start' },
  ribbonLeft: { position: 'absolute', left: 13, top: 36, width: 13, height: 28, transform: [{ rotate: '18deg' }] },
  ribbonRight: { position: 'absolute', right: 13, top: 36, width: 13, height: 28, transform: [{ rotate: '-18deg' }] },
  sealOuter: { width: 51, height: 51, borderRadius: 26, borderWidth: 3, alignItems: 'center', justifyContent: 'center', shadowColor: '#35200D', shadowOpacity: 0.25, shadowRadius: 3, elevation: 3 },
  sealInner: { width: 39, height: 39, borderRadius: 20, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  sealGlyph: { fontSize: 23, lineHeight: 29, fontWeight: '900' },
  remaining: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 7 },
  remainingTrack: { flex: 1, height: 3, borderRadius: 2, backgroundColor: '#E3D5B7', overflow: 'hidden' },
  remainingFill: { height: '100%', backgroundColor: '#BA8E34' },
  remainingCount: { color: '#8C7858', fontSize: 9, fontWeight: '700' },
});
