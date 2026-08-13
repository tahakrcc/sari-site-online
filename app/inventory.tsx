import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from 'convex/react';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehicleCanvas } from '@/components/3d/VehicleCanvas';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAllListings, useAllVehicles } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { api } from '@/convex/_generated/api';

type Tab = 'garage';
const TABS: { id: Tab; label: string; mono: string }[] = [
  { id: 'garage', label: 'Garaj', mono: 'VA' },
];

export default function InventoryScreen() {
  const router = useRouter();
  const player = usePlayerStore((state) => state.player);
  const allVehicles = useAllVehicles();
  const allListings = useAllListings();
  const myAssets = useQuery(api.classifieds.myAssets) ?? [];
  const rentals = useQuery(api.rentals.activeRentals) ?? { asRenter: [], asOwner: [] };
  const rentedOutByVehicle = new Map(rentals.asOwner.filter((r) => r.vehicleId).map((r) => [r.vehicleId, r]));
  const [tab, setTab] = useState<Tab>('garage');

  // ── Garaj: Oyuncunun sahip olduğu araçlar
  const ownedVehicles = player.ownedVehicleIds
    .map((id) => allVehicles.find((v) => v.id === id))
    .filter((v) => v !== undefined);

  // Her aracın piyasa değerini hesapla: aynı marka+model aktif ilanlardan ortalama, yoksa araç marketValue
  const vehicleWithMarket = ownedVehicles.map((v) => {
    const similar = allListings.filter(
      (l) => l.brand === v.brand && l.model === v.model && l.id !== v.id,
    );
    const avgPrice =
      similar.length > 0
        ? Math.round(similar.reduce((sum, l) => sum + l.price, 0) / similar.length)
        : v.marketValue;
    return { ...v, estimatedValue: avgPrice };
  });
  const garageTotal = vehicleWithMarket.reduce((sum, v) => sum + v.estimatedValue, 0);

  const grandTotal = garageTotal;
  const categoryTotal = garageTotal;
  const categoryCount = ownedVehicles.length;

  return (
    <View style={styles.screen}>
      <MarketHeader title="Envanterim" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {/* Toplam Portföy */}
        <View style={styles.hero}>
          <Text style={styles.heroLabel}>TOPLAM PORTFÖY DEĞERİ</Text>
          <Text style={styles.heroValue}>{formatPrice(grandTotal)}</Text>
          <View style={styles.heroBreakdown}>
            <BreakdownChip label="Garaj" value={garageTotal} count={ownedVehicles.length} />
          </View>
        </View>

        {/* Sekmeler */}
        <View style={styles.tabs}>
          {TABS.map((t) => (
            <Pressable
              key={t.id}
              accessibilityLabel={`${t.label} sekmesi`}
              onPress={() => setTab(t.id)}
              style={[styles.tab, tab === t.id && styles.tabActive]}
            >
              <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* Kategori Özeti */}
        <View style={styles.catSummary}>
          <Text style={styles.catCount}>{categoryCount} varlık</Text>
          <Text style={styles.catTotal}>{formatPrice(categoryTotal)}</Text>
        </View>

        {/* Garaj Listesi */}
        {tab === 'garage' && (
          vehicleWithMarket.length > 0 ? vehicleWithMarket.slice(0, 4).map((v) => {
            const isListed = allListings.some((l) => l.vehicleId === v.id);
            const rentedOut = rentedOutByVehicle.get(v.id);
            return (
              <View key={v.id} style={styles.card}>
                <Pressable
                  accessibilityLabel={`${v.brand} ${v.model} detayı`}
                  onPress={() => router.push(`/vehicle/${v.id}`)}
                  style={styles.cardTop}
                >
                  <View style={{ width: 140, height: 90, backgroundColor: '#E9EBEE' }}>
                    <VehicleCanvas color={v.color as any} category={v.category as any} brand={v.brand} autoRotate={true} />
                  </View>
                  <View style={styles.cardCopy}>
                    <Text style={styles.cardTitle} numberOfLines={1}>{v.brand} {v.model} {v.trim}</Text>
                    <Text style={styles.cardMeta}>{v.year} · {v.categoryLabel}</Text>
                    <Text style={styles.cardPrice}>Piyasa: {formatPrice(v.estimatedValue)}</Text>
                  </View>
                  <AppIcon name="right" size={15} color={colors.subtle} />
                </Pressable>
                <View style={styles.cardActions}>
                  {rentedOut ? (
                    <View style={[styles.cardAction, styles.cardActionFull]}>
                      <AppIcon name="verified" size={14} color={'#8A6B00'} />
                      <Text style={[styles.cardActionText, { color: '#8A6B00' }]}>KİRADA · {rentedOut.daysLeft} gün</Text>
                    </View>
                  ) : isListed ? (
                    <View style={[styles.cardAction, styles.cardActionFull]}>
                      <AppIcon name="verified" size={14} color={colors.success} />
                      <Text style={[styles.cardActionText, { color: colors.success }]}>İlanda</Text>
                    </View>
                  ) : (
                    <Pressable
                      accessibilityLabel={`${v.brand} ${v.model} ilan ver`}
                      onPress={() => router.push({ pathname: '/create', params: { vehicleId: v.id } } as any)}
                      style={[styles.cardAction, styles.cardActionFull]}
                    >
                      <AppIcon name="document" size={14} color={colors.brandBlue} />
                      <Text style={styles.cardActionText}>İlan Ver</Text>
                    </Pressable>
                  )}
                </View>
              </View>
            );
          }) : (
            <EmptyState text="Garajında araç yok. Sistem pazarından araç satın alarak garajına ekle." />
          )
        )}
        {tab === 'garage' && vehicleWithMarket.length > 4 && (
          <View style={{ padding: 12, alignItems: 'center' }}>
            <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '500' }}>+ {vehicleWithMarket.length - 4} araç daha (3D limiti nedeniyle gizlendi)</Text>
          </View>
        )}

        {/* Kiraladıklarım — kira süresince envanterde durur, bitince düşer */}
        {rentals.asRenter.length > 0 && (
          <>
            <View style={styles.sectionHead}>
              <Text style={styles.sectionTitle}>KİRALADIKLARIM</Text>
              <Text style={styles.sectionSub}>Kira bitince envanterinden düşer</Text>
            </View>
            {rentals.asRenter.map((r) => {
              const v = allVehicles.find((x) => x.id === r.vehicleId);
              return (
                <View key={r.id} style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={{ width: 140, height: 90, backgroundColor: '#E9EBEE' }}>
                      {v ? (
                        <VehicleCanvas color={v.color as any} category={v.category as any} brand={v.brand} autoRotate={true} />
                      ) : (
                        <View style={styles.rentPlaceholder}><Text style={styles.rentPlaceholderText}>KİRALIK</Text></View>
                      )}
                    </View>
                    <View style={styles.cardCopy}>
                      <Text style={styles.cardTitle} numberOfLines={1}>{r.title}</Text>
                      <Text style={styles.cardMeta}>{r.counterpartyName}</Text>
                      <Text style={[styles.cardPrice, { color: '#8A6B00' }]}>KİRALIK · {r.started ? `${r.daysLeft} gün kaldı` : 'başlıyor'}</Text>
                    </View>
                  </View>
                </View>
              );
            })}
          </>
        )}

      </ScrollView>
    </View>
  );
}

function BreakdownChip({ label, value, count }: { label: string; value: number; count: number }) {
  return (
    <View style={styles.bChip}>
      <Text style={styles.bChipLabel}>{label} ({count})</Text>
      <Text style={styles.bChipValue}>{formatPrice(value)}</Text>
    </View>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <AppIcon name="search" size={26} color={colors.subtle} />
      <Text style={styles.emptyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingBottom: spacing.xxxl },

  // Hero
  hero: { padding: spacing.xl, borderBottomWidth: 3, borderBottomColor: colors.primary, backgroundColor: colors.surface },
  heroLabel: { color: colors.muted, fontSize: 8, fontWeight: '900', letterSpacing: 1 },
  heroValue: { color: colors.brandBlue, fontSize: 28, fontWeight: '800', marginTop: 6 },
  heroBreakdown: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  bChip: { flex: 1, padding: spacing.sm, backgroundColor: '#F5F7FA', borderWidth: 1, borderColor: colors.border },
  bChipLabel: { color: colors.muted, fontSize: 7, fontWeight: '700' },
  bChipValue: { color: colors.ink, fontSize: 11, fontWeight: '800', marginTop: 3 },

  // Tabs
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface },
  tab: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: colors.brandBlue },
  tabText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  tabTextActive: { color: colors.brandBlue },

  // Category Summary
  catSummary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, backgroundColor: '#F5F7FA', borderBottomWidth: 1, borderBottomColor: colors.border },
  catCount: { color: colors.muted, fontSize: 9, fontWeight: '700' },
  catTotal: { color: colors.brandBlue, fontSize: 13, fontWeight: '800' },

  // Card
  card: { marginHorizontal: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  cardTop: { flexDirection: 'row', alignItems: 'center', padding: spacing.md },
  cardCopy: { flex: 1, marginLeft: spacing.md },
  cardTitle: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  cardMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  cardPrice: { color: colors.brandBlue, fontSize: 11, fontWeight: '800', marginTop: 4 },
  cardActions: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border },
  cardAction: { flex: 1, height: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderLeftWidth: 1, borderLeftColor: colors.border },
  cardActionFull: { borderLeftWidth: 0 },
  cardActionText: { color: colors.brandBlue, fontSize: 9, fontWeight: '800' },

  // Asset mark (for classified)
  assetMark: { width: 56, height: 56, alignItems: 'center', justifyContent: 'center', backgroundColor: '#E9EBEE' },
  assetMarkText: { color: colors.brandBlue, fontSize: 16, fontWeight: '700' },

  // Sections
  sectionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: 10, fontWeight: '900', letterSpacing: 0.6 },
  sectionSub: { color: colors.subtle, fontSize: 8 },
  rentPlaceholder: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rentPlaceholderText: { color: colors.subtle, fontSize: 9, fontWeight: '900' },

  // Empty
  empty: { alignItems: 'center', padding: spacing.xxxl, margin: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: spacing.md, lineHeight: 14 },
});
