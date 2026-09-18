import { Suspense, useState } from 'react';
import { ActivityIndicator, View, StyleSheet, ScrollView, Platform, Pressable } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { Canvas } from '@react-three/fiber/native';
import { OrbitControls } from '@react-three/drei/native';
import { StudioEnvironment } from '@/components/3d/StudioEnvironment';
import { GalleryBuilding } from '../3d/GalleryBuilding';
import { ThreeBoundary } from '../3d/ThreeBoundary';
import { AppIcon } from '@/components/ui/AppIcon';
import { colors, spacing } from '@/constants/theme';
import { WebViewGalleryViewer } from '@/components/3d/WebViewGalleryViewer';

// 3D, web'de R3F; native'de güvenli tarayıcı motoru içinde çalışır.
const ENABLE_3D = Platform.OS === 'web';

const TIERS = [
  { level: 1, title: 'Butik Galeri', req: 'Seviye 10-14', perks: ['12 araç envanteri', '15 konsinye', '3 vitrin aracı', 'Analiz paneli'] },
  { level: 2, title: 'Lüks Galeri', req: 'Seviye 15-24', perks: ['24 araç envanteri', '30 konsinye', '6 vitrin aracı', 'Daha düşük komisyon tavanı'] },
  { level: 3, title: 'Premium Plaza', req: 'Seviye 25+', perks: ['40 araç envanteri', '60 konsinye', '10 vitrin aracı', 'Premium bina ve tema'] },
] as const;

export function GalleryTiersPreview({ currentTier }: { currentTier: number }) {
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
                {ENABLE_3D ? (
                  <ThreeBoundary>
                    <Canvas frameloop="demand" camera={{ position: [-11, 7, 14], fov: 48 }}>
                      <color attach="background" args={['#DDE3E7']} />
                      <ambientLight intensity={1.15} />
                      <directionalLight position={[5, 10, 8]} intensity={2.2} />

                      <GalleryBuilding tier={tier.level} name="GALERİ" showSignage={false} />
                      <Suspense fallback={null}>
                        <StudioEnvironment />
                      </Suspense>

                      <OrbitControls target={[0, 1.5, -7]} enableZoom={false} enablePan={false} enableRotate={false} maxPolarAngle={Math.PI / 2.1} />
                    </Canvas>
                  </ThreeBoundary>
                ) : <NativeTierPreview tier={tier.level} />}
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

function NativeTierPreview({ tier }: { tier: 1 | 2 | 3 }) {
  const [reloadKey, setReloadKey] = useState(0);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(false);
  if (error) {
    return (
      <View style={styles.previewFallback}>
        <AppIcon name="warning" size={24} color={colors.muted} />
        <Text style={styles.previewFallbackText}>Önizleme yüklenemedi.</Text>
        <Pressable
          accessibilityLabel={`${tier}. seviye galeri önizlemesini tekrar yükle`}
          onPress={() => { setError(false); setReady(false); setReloadKey((value) => value + 1); }}
          style={styles.retryButton}
        >
          <Text style={styles.retryText}>TEKRAR DENE</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <View style={styles.nativePreview}>
      {!ready ? <View pointerEvents="none" style={styles.previewLoading}><ActivityIndicator color={colors.brandBlue} /></View> : null}
      <WebViewGalleryViewer
        key={`${tier}-${reloadKey}`}
        carUrls={[]}
        galleryName="GALERİ"
        tier={tier}
        backgroundColor="#DDE3E7"
        onReady={() => setReady(true)}
        onError={() => setError(true)}
      />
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
    backgroundColor: '#DDE3E7',
  },
  nativePreview: {
    flex: 1,
  },
  previewLoading: {
    ...StyleSheet.absoluteFill,
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDE3E7',
  },
  previewFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#DDE3E7',
    gap: spacing.sm,
  },
  previewFallbackText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  retryButton: { minHeight: 34, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: colors.surface },
  retryText: { color: colors.brandBlue, fontSize: 9, fontWeight: '900' },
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
