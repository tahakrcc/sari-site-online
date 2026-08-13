import React, { Suspense } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { useIsFocused } from '@/hooks/useIsFocused';
import { Canvas } from '@react-three/fiber';
import { Environment, OrbitControls } from '@react-three/drei';
import { GalleryBuilding } from '../3d/GalleryBuilding';
import { colors, spacing } from '@/constants/theme';

const TIERS = [
  { level: 1, title: 'Butik Galeri', req: 'Seviye 8-14', perks: ['12 araç envanteri', '15 konsinye', '3 vitrin aracı', 'Analiz paneli'] },
  { level: 2, title: 'Lüks Galeri', req: 'Seviye 15-24', perks: ['24 araç envanteri', '30 konsinye', '6 vitrin aracı', 'Daha düşük komisyon tavanı'] },
  { level: 3, title: 'Premium Plaza', req: 'Seviye 25+', perks: ['40 araç envanteri', '60 konsinye', '10 vitrin aracı', 'Premium bina ve tema'] },
] as const;

export function GalleryTiersPreview({ currentTier }: { currentTier: number }) {
  const isFocused = useIsFocused();

  return (
    <View style={styles.container}>
      <Text style={styles.sectionTitle}>Galeri Binası Gelişimi</Text>
      <Text style={styles.sectionDesc}>
        Oyuncu seviyen arttıkça, fotoğraf stüdyosunda araçlarının arkasında beliren 3D galeri binan da büyür.
      </Text>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.scrollContent}>
        {TIERS.map((tier) => {
          const isCurrent = currentTier === tier.level;
          return (
            <View key={tier.level} style={[styles.card, isCurrent && styles.cardActive]}>
              <View style={styles.canvasContainer}>
                <Canvas frameloop={isFocused && isCurrent ? 'always' : 'never'} camera={{ position: [-10, 8, 12], fov: 45 }}>
                  <color attach="background" args={['#252535']} />
                  <ambientLight intensity={0.5} />
                  <directionalLight position={[5, 10, 5]} intensity={1.5} />
                  
                  <Suspense fallback={null}>
                    <GalleryBuilding tier={tier.level} name="GALERİ" />
                    <Environment preset="city" />
                  </Suspense>
                  
                  <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={1.0} maxPolarAngle={Math.PI / 2.1} />
                </Canvas>
              </View>
              <View style={styles.cardInfo}>
                <Text style={styles.tierTitle}>{tier.title}</Text>
                <Text style={styles.tierReq}>{tier.req}</Text>
                <View style={styles.perks}>{tier.perks.map((perk) => <Text key={perk} style={styles.perk}>✓ {perk}</Text>)}</View>
                {isCurrent && <View style={styles.badge}><Text style={styles.badgeText}>MEVCUT SEVİYE</Text></View>}
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginTop: spacing.xl,
    paddingVertical: spacing.lg,
    backgroundColor: colors.surface,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.ink,
    paddingHorizontal: spacing.lg,
    marginBottom: 4,
  },
  sectionDesc: {
    fontSize: 12,
    color: colors.muted,
    paddingHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    lineHeight: 18,
  },
  scrollContent: {
    paddingHorizontal: spacing.lg,
    gap: spacing.md,
  },
  card: {
    width: 220,
    backgroundColor: '#FAFAFA',
    borderWidth: 1,
    borderColor: '#EEEEEE',
    borderRadius: 12,
    overflow: 'hidden',
  },
  cardActive: {
    borderColor: colors.brandBlue,
    borderWidth: 2,
  },
  canvasContainer: {
    height: 160,
    backgroundColor: '#252535',
  },
  cardInfo: {
    padding: spacing.md,
    alignItems: 'center',
  },
  tierTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.ink,
  },
  tierReq: {
    fontSize: 11,
    color: colors.muted,
    marginTop: 2,
  },
  perks: { alignSelf: 'stretch', marginTop: spacing.sm },
  perk: { color: colors.muted, fontSize: 9, lineHeight: 15 },
  badge: {
    marginTop: spacing.sm,
    backgroundColor: colors.brandBlue,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 4,
  },
  badgeText: {
    color: colors.surface,
    fontSize: 9,
    fontWeight: '800',
  },
});
