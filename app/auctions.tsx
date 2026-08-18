import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, spacing } from '@/constants/theme';
import { auctionDisplayStatus, formatAuctionCountdown, highestAuctionBid } from '@/data/auctions';
import { formatPrice } from '@/data/mock';
import { useAllVehiclesState } from '@/hooks/useMarketData';
import { usePlayerStore } from '@/store/player';
import { useAuctionsState } from '@/hooks/api';

export default function AuctionsScreen() {
  const router = useRouter();
  const auctionsState = useAuctionsState();
  const vehiclesState = useAllVehiclesState();
  const auctions = auctionsState.items;
  const vehicles = vehiclesState.items;
  const isAdmin = usePlayerStore((state) => state.player.role === 'admin');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    // Sunucudaki cron biten açık artırmaları sonuçlandırır; burada yalnızca geri sayımı güncelliyoruz.
    const timer = setInterval(() => setNow(Date.now()), 1_000);
    return () => clearInterval(timer);
  }, []);

  const ordered = [...auctions].sort((a, b) => Date.parse(a.endsAt) - Date.parse(b.endsAt));

  return <View style={styles.screen}><MarketHeader title="Açık Artırmalar" compact onBack={() => router.back()} /><View style={styles.header}><View style={styles.liveDot} /><Text style={styles.headerTitle}>CANLI KOLEKSİYON İHALELERİ</Text>{isAdmin ? <Pressable accessibilityLabel="Açık artırma başlat" onPress={() => router.push('/admin/auction/new')} style={styles.startButton}><Text style={styles.startButtonText}>+ BAŞLAT</Text></Pressable> : <Text style={styles.headerCount}>{auctions.filter((auction) => auctionDisplayStatus(auction, now) === 'active').length} aktif</Text>}</View><ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
    {ordered.map((auction) => { const vehicle = vehicles.find((item) => item.id === auction.vehicleId); if (!vehicle) return null; const status = auctionDisplayStatus(auction, now); const highest = highestAuctionBid(auction); return <Pressable accessibilityLabel={`${vehicle.brand} ${vehicle.model} açık artırmasını aç`} key={auction.id} onPress={() => router.push(`/auction/${auction.id}`)} style={styles.card}><View style={[styles.thumb, { width: 116, height: 94 }]}><View style={{ flex: 1, pointerEvents: 'none' }}><VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} style={{ flex: 1, width: '100%' }} /></View><Text style={[styles.status, status === 'active' ? styles.active : status === 'scheduled' ? styles.scheduled : styles.ended]}>{status === 'active' ? 'CANLI' : status === 'scheduled' ? 'YAKLAŞAN' : 'SONUÇLANDI'}</Text></View><View style={styles.copy}><Text style={styles.title}>{vehicle.brand} {vehicle.model}{vehicle.specialName ? ` ${vehicle.specialName}` : ''}</Text><Text style={styles.serial}>{vehicle.serialNumber ?? vehicle.id}</Text><Text style={styles.priceLabel}>{highest ? 'EN YÜKSEK TEKLİF' : 'BAŞLANGIÇ FİYATI'}</Text><Text style={styles.price}>{formatPrice(highest?.amount ?? auction.startingPrice)}</Text><Text style={styles.timer}>{status === 'active' ? `${formatAuctionCountdown(auction.endsAt, now)} kaldı` : status === 'scheduled' ? `${formatAuctionCountdown(auction.startsAt, now)} sonra` : auction.winner ? `${auction.winner.displayName} kazandı` : 'Teklif verilmedi'}</Text></View><AppIcon name="right" size={15} color={colors.subtle} /></Pressable>; })}
    {auctionsState.isLoading || vehiclesState.isLoading ? <ScreenState kind="loading" title="Açık artırmalar yükleniyor" description="İhale ve araç verileri hazırlanıyor." /> : ordered.length === 0 && <View style={styles.empty}><AppIcon name="bell" size={30} color={colors.subtle} /><Text style={styles.emptyTitle}>Açık artırma bulunmuyor</Text><Text style={styles.emptyText}>Admin tarafından açık artırmaya çıkarılan özel araçlar burada görünür.</Text></View>}
  </ScrollView></View>;
}

const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, header: { height: 44, flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.lg, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }, liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.danger, marginRight: 7 }, headerTitle: { flex: 1, color: colors.ink, fontSize: 8, fontWeight: '900', letterSpacing: 0.7 }, headerCount: { color: colors.brandBlue, fontSize: 8, fontWeight: '700' }, startButton: { paddingHorizontal: 10, paddingVertical: 6, backgroundColor: colors.brandBlue }, startButtonText: { color: colors.surface, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 }, content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl }, card: { flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, thumb: { width: 104, height: 78, backgroundColor: '#E9EBEE' }, status: { position: 'absolute', left: 5, top: 5, paddingHorizontal: 6, paddingVertical: 4, overflow: 'hidden', color: colors.surface, fontSize: 7, fontWeight: '900' }, active: { backgroundColor: colors.danger }, scheduled: { color: colors.ink, backgroundColor: colors.primary }, ended: { backgroundColor: colors.muted }, copy: { flex: 1, marginLeft: spacing.md }, title: { color: colors.ink, fontSize: 11, fontWeight: '800' }, serial: { color: colors.primaryDark, fontSize: 8, fontWeight: '800', marginTop: 3 }, priceLabel: { color: colors.muted, fontSize: 7, fontWeight: '700', marginTop: 6 }, price: { color: colors.brandBlue, fontSize: 14, fontWeight: '900', marginTop: 2 }, timer: { color: colors.success, fontSize: 8, fontWeight: '700', marginTop: 4 }, empty: { alignItems: 'center', padding: spacing.xxxl, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, emptyTitle: { color: colors.ink, fontSize: 12, fontWeight: '700', marginTop: spacing.md }, emptyText: { color: colors.muted, fontSize: 9, textAlign: 'center', marginTop: 4 } });
