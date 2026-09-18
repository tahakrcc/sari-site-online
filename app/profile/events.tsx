import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, radius, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useMyVehicleEvents } from '@/hooks/useMarketData';
import { useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { useState } from 'react';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { BodyConditionMap, BodyPartId } from '@/types/market';
import { errorMessage } from '@/lib/errors';

export default function EventsScreen() {
  const router = useSafeRouter();
  const { items: events, canLoadMore, isLoadingFirst, isLoadingMore, loadMore } = useMyVehicleEvents();
  const hideVehicleEvent = useMutation(api.vehicles.hideVehicleEvent);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [expandedId, setExpandedId] = useState<string | null>(null);

  const handleHide = (eventId: (typeof events)[number]['_id']) => {
    Alert.alert(
      'Listemden Kaldır',
      'Bu kayıt yalnızca sizin olay listenizden kaldırılır. Aracın geçmişi, trameri ve kondisyonu değişmez.',
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Kaldır',
          style: 'destructive',
          onPress: async () => {
            setBusyId(eventId);
            try {
              await hideVehicleEvent({ eventId });
              if (expandedId === eventId) setExpandedId(null);
            } catch (error) {
              Alert.alert('Kayıt kaldırılamadı', errorMessage(error, 'Kayıt kaldırılamadı. Lütfen tekrar dene.'));
            } finally {
              setBusyId(null);
            }
          },
        },
      ],
    );
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Araç Olayları ve Kazalar" compact onBack={() => router.back()} />
      <FlatList
        data={events}
        keyExtractor={(item) => item._id}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={isLoadingFirst
          ? <ScreenState kind="loading" title="Araç geçmişin yükleniyor" description="Olay ve kaza kayıtların hazırlanıyor." />
          : <ScreenState kind="empty" icon="car" title="Kaza Kaydı Yok" description="Sahibi olduğunuz araçlara ait bir kaza veya tramer kaydı bulunmuyor." />}
        ListFooterComponent={events.length === 0 ? null : isLoadingMore
          ? <ScreenState kind="loading" compact title="Eski olaylar yükleniyor" />
          : canLoadMore
            ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Daha eski araç olaylarını yükle"
                onPress={loadMore}
                style={styles.loadMore}
              >
                <AppIcon name="down" size={15} color={colors.brandBlue} />
                <Text style={styles.loadMoreText}>Daha Eski Olayları Yükle</Text>
              </Pressable>
            )
            : <Text style={styles.endText}>Tüm olaylar gösteriliyor.</Text>}
        renderItem={({ item }) => {
          const date = new Intl.DateTimeFormat(runtimeLocaleTag(), {
            dateStyle: 'medium',
            timeStyle: 'short',
          }).format(item._creationTime);
          
          const isCrash = item.type === 'accident';
          const isExpanded = expandedId === item._id;

          return (
            <View style={[styles.card, isCrash && styles.cardDanger]}>
              <Pressable 
                style={[styles.cardHeader, isCrash && styles.cardHeaderDanger]}
                onPress={() => setExpandedId(isExpanded ? null : item._id)}
              >
                <View style={styles.headerLeft}>
                  <AppIcon name={isCrash ? "warning" : "document"} size={14} color={isCrash ? colors.danger : colors.subtle} />
                  <Text style={[styles.date, isCrash && { color: colors.danger }]}>{date}</Text>
                </View>
                <View style={styles.headerRight}>
                  <Text style={styles.headerVehicleName}>{item.vehicle.brand} {item.vehicle.model}</Text>
                  <AppIcon name={isExpanded ? "up" : "down"} size={16} color={colors.subtle} />
                </View>
              </Pressable>

              {isExpanded && (
                <View style={styles.cardBody}>
                  {isCrash && item.damagedParts && item.damagedParts.length > 0 && (
                    <View style={styles.schemaWrapper}>
                      <BodyConditionSelector 
                        category={item.vehicle.category}
                        value={
                          item.damagedParts?.reduce((acc, part) => {
                            acc[part as BodyPartId] = 'damaged';
                            return acc;
                          }, {} as BodyConditionMap) || {}
                        } 
                        readonly 
                      />
                    </View>
                  )}
                  
                  <Text style={styles.description}>{item.description || item.title}</Text>
                  
                  {isCrash && item.isDamaged && (
                    <View style={styles.actions}>
                      {!item.partsOnly ? (
                        <Pressable
                          style={[styles.btn, styles.btnRepair]}
                          onPress={() => router.push(`/vehicle/repair/${item.vehicle.gameId}`)}
                        >
                          <AppIcon name="settings" size={14} color={colors.brandBlue} />
                          <Text style={styles.btnRepairText}>{`Tamir Et (${formatPrice(item.repairCost)})`}</Text>
                        </Pressable>
                      ) : null}
                      {item.canScrap ? (
                        <Pressable 
                          style={[styles.btn, styles.btnScrap, busyId === item.vehicle.gameId && styles.btnDisabled]} 
                          disabled={busyId === item.vehicle.gameId}
                          onPress={() => router.push(`/vehicle/scrap/${item.vehicle.gameId}`)}
                        >
                          <AppIcon name="close" size={14} color={colors.danger} />
                          <Text style={styles.btnScrapText}>{item.partsOnly ? 'Parçalık Satış' : 'Hurdaya Git'}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  )}
                  <Pressable
                    style={[styles.hideButton, busyId === item._id && styles.btnDisabled]}
                    disabled={busyId === item._id}
                    onPress={() => handleHide(item._id)}
                  >
                    <AppIcon name="close" size={14} color={colors.subtle} />
                    <Text style={styles.hideButtonText}>Listemden Kaldır</Text>
                  </Pressable>
                </View>
              )}
            </View>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  card: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' },
  cardDanger: { borderColor: '#FCA5A5', backgroundColor: '#FEF2F2' },
  
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderBottomWidth: 1, borderColor: colors.border },
  cardHeaderDanger: { borderColor: '#FCA5A5' },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  date: { fontSize: 11, color: colors.subtle, fontWeight: '800', letterSpacing: 0.5 },
  
  crashBadge: { backgroundColor: colors.danger, paddingHorizontal: 8, paddingVertical: 4, borderRadius: radius.sm },
  crashBadgeText: { color: colors.surface, fontSize: 9, fontWeight: '900', letterSpacing: 1 },

  headerRight: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  headerVehicleName: { fontSize: 13, fontWeight: '800', color: colors.ink },
  
  cardBody: { padding: spacing.lg, paddingBottom: 0 },
  schemaWrapper: { marginBottom: spacing.lg },
  
  description: { fontSize: 14, color: colors.ink, lineHeight: 22, marginBottom: spacing.lg },
  
  actions: { flexDirection: 'row', gap: spacing.md, paddingBottom: spacing.lg },
  btn: { flex: 1, height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.md, borderWidth: 1 },
  btnRepair: { backgroundColor: colors.surface, borderColor: colors.brandBlue },
  btnRepairText: { color: colors.brandBlue, fontSize: 13, fontWeight: '800' },
  btnScrap: { backgroundColor: colors.surface, borderColor: colors.danger },
  btnScrapText: { color: colors.danger, fontSize: 13, fontWeight: '800' },
  btnDisabled: { opacity: 0.5 },
  hideButton: { minHeight: 44, marginHorizontal: -spacing.lg, paddingHorizontal: spacing.lg, borderTopWidth: 1, borderColor: colors.border, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  hideButtonText: { color: colors.subtle, fontSize: 12, fontWeight: '800' },
  loadMore: { minHeight: 48, borderWidth: 1, borderColor: colors.brandBlue, borderRadius: radius.md, backgroundColor: colors.surface, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm },
  loadMoreText: { color: colors.brandBlue, fontSize: 11, fontWeight: '900' },
  endText: { color: colors.subtle, fontSize: 10, fontWeight: '700', textAlign: 'center', paddingVertical: spacing.sm },
});
