import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, Pressable, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useQuery, useMutation } from 'convex/react';
import { api } from '@/convex/_generated/api';
import { colors, radius, spacing } from '@/constants/theme';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { AppIcon } from '@/components/ui/AppIcon';
import { formatPrice } from '@/data/mock';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { BodyConditionSelector } from '@/components/vehicle/BodyConditionSelector';
import { BodyConditionMap } from '@/types/market';
export default function ScrapVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  
  const scrapInfo = useQuery(api.vehicles.getVehicleScrapInfo, { vehicleGameId: id });
  const requestOffer = useMutation(api.vehicles.requestScrapOffer);
  const scrapVehicle = useMutation(api.vehicles.scrapVehicle);
  
  const [busy, setBusy] = useState(false);
  const [isRevealing, setIsRevealing] = useState(false);

  if (scrapInfo === undefined) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Hurda Satışı" compact onBack={() => router.back()} />
        <View style={styles.center}><ActivityIndicator size="large" color={colors.brandBlue} /></View>
      </View>
    );
  }

  if (scrapInfo === null) {
    return (
      <View style={styles.screen}>
        <MarketHeader title="Hurda Satışı" compact onBack={() => router.back()} />
        <View style={styles.center}>
          <AppIcon name="warning" size={48} color={colors.muted} />
          <Text style={styles.errorText}>Araç bulunamadı veya hurdaya satılamaz.</Text>
          <Pressable style={styles.backBtn} onPress={() => router.back()}>
            <Text style={styles.backBtnText}>Geri Dön</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  const { vehicle, bodyParts, damageRecord, scrapOffer, baseScrapPrice, damageClass, repairSuccessChance } = scrapInfo;
  
  const handleRequestOffer = async () => {
    try {
      setBusy(true);
      setIsRevealing(true);
      await requestOffer({ vehicleGameId: id });
      setTimeout(() => {
        setIsRevealing(false);
      }, 1500);
    } catch (e: any) {
      alert(e.message || 'Bir hata oluştu');
    } finally {
      setBusy(false);
    }
  };

  const handleSell = async () => {
    try {
      setBusy(true);
      await scrapVehicle({ vehicleGameId: id });
      router.back();
    } catch (e: any) {
      alert(e.message || 'Bir hata oluştu');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={styles.screen}>
      <MarketHeader title="Hurdacı" compact onBack={() => router.back()} />
      <ScrollView contentContainerStyle={styles.content}>
        
        <View style={styles.vehicleCard}>
          <View style={styles.photoWrapper}>
            <VehiclePhoto photoUrls={vehicle.photoUrls} label={vehicle.categoryLabel} style={StyleSheet.absoluteFill} />
          </View>
          <Text style={styles.vehicleName}>{vehicle.brand} {vehicle.model}</Text>
          <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.mileage.toLocaleString('tr-TR')} km</Text>
          <View style={styles.damageBox}>
            <View style={styles.damageBoxHeader}>
              <AppIcon name="warning" size={16} color={colors.danger} />
              <Text style={styles.damageBoxTitle}>Araç kondisyon şeması</Text>
            </View>
            <Text style={styles.damageText}>
              Hasar kaydı: {damageRecord > 0 ? formatPrice(damageRecord) : 'Kayıt yok'}
            </Text>
            <View style={styles.damageMetaRow}>
              <Text style={styles.damageClassText}>{damageClass === 'total_loss' ? 'PERT' : 'AĞIR HASARLI'}</Text>
              {damageClass === 'total_loss' ? (
                <Text style={styles.repairChanceText}>Tahmini tamir şansı: %{repairSuccessChance}</Text>
              ) : null}
            </View>
            <BodyConditionSelector value={bodyParts as BodyConditionMap} category={vehicle.category} readonly />
          </View>
        </View>

        <View style={styles.dealerSection}>
          <View style={styles.dealerAvatar}>
            <AppIcon name="profile" size={24} color={colors.surface} />
          </View>
          <Text style={styles.dealerTitle}>Hurdacı Rüstem Usta</Text>
          
          {scrapOffer ? (
            <View style={styles.offerBox}>
              <Text style={styles.chatBubble}>
                "Ooo kaporta fena göçmüş ustam! Ben bunu alırım ama anca parçalarını satarım. İyice hesapladım, sana son teklifim budur. İşine gelirse peşin sayarım!"
              </Text>
              <Text style={styles.offerPrice}>{formatPrice(scrapOffer)}</Text>
              
              <View style={styles.actions}>
                <Pressable 
                  style={[styles.btn, styles.btnPrimary, busy && styles.btnDisabled]} 
                  disabled={busy} 
                  onPress={handleSell}
                >
                  <Text style={styles.btnPrimaryText}>{busy ? 'Satılıyor...' : 'Teklifi Kabul Et ve Sat'}</Text>
                </Pressable>
                <Pressable 
                  style={[styles.btn, styles.btnSecondary, busy && styles.btnDisabled]} 
                  disabled={busy} 
                  onPress={() => router.back()}
                >
                  <Text style={styles.btnSecondaryText}>Vazgeç</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.offerBox}>
              <Text style={styles.chatBubble}>
                "Aracın fena hasar almış ustam. İstersen hiç uğraşma sana peşin şu parayı sayayım arabayı bırak. Yok dersen, aracı detaylı incelerim, zarlarsın şansını. Ama benden çıkan fiyata satmak zorunda kalırsın, benden günah gitti!"
              </Text>
              
              <View style={styles.actionsVertical}>
                <Pressable 
                  style={[styles.btn, styles.btnPrimary, busy && styles.btnDisabled]} 
                  disabled={busy} 
                  onPress={handleSell}
                >
                  <Text style={styles.btnPrimaryText}>Hemen Sat ({formatPrice(baseScrapPrice)})</Text>
                </Pressable>
                
                <Pressable 
                  style={[styles.btn, styles.btnRisk, busy && styles.btnDisabled]} 
                  disabled={busy} 
                  onPress={handleRequestOffer}
                >
                  {isRevealing ? (
                    <ActivityIndicator size="small" color={colors.surface} />
                  ) : (
                    <>
                      <AppIcon name="warning" size={14} color={colors.surface} />
                      <Text style={styles.btnRiskText}>Hurdacıdan Teklif İste (Riskli)</Text>
                    </>
                  )}
                </Pressable>
                <Text style={styles.riskHint}>%20 ile %40 arası yeni bir fiyat verilir.</Text>
              </View>
            </View>
          )}
        </View>

      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl },
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxxl },
  
  errorText: { color: colors.muted, marginTop: spacing.md, textAlign: 'center' },
  backBtn: { marginTop: spacing.lg, padding: spacing.md, backgroundColor: colors.surface, borderRadius: radius.sm },
  backBtnText: { color: colors.brandBlue, fontWeight: '700' },

  vehicleCard: { backgroundColor: colors.surface, borderRadius: radius.lg, padding: spacing.md, borderWidth: 1, borderColor: colors.border },
  photoWrapper: { height: 160, borderRadius: radius.md, overflow: 'hidden', backgroundColor: '#E4E8EA', marginBottom: spacing.md, borderWidth: 1, borderColor: colors.border },
  vehicleName: { fontSize: 18, fontWeight: '900', color: colors.ink },
  vehicleMeta: { fontSize: 13, color: colors.subtle, marginTop: 4 },
  
  damageBox: { marginTop: spacing.md, backgroundColor: '#FEF2F2', padding: spacing.md, borderRadius: radius.sm, borderWidth: 1, borderColor: '#FCA5A5' },
  damageBoxHeader: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  damageBoxTitle: { fontSize: 12, fontWeight: '800', color: colors.danger },
  damageText: { fontSize: 13, color: colors.ink, lineHeight: 20 },
  damageMetaRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm, marginBottom: spacing.sm },
  damageClassText: { color: colors.danger, fontSize: 10, fontWeight: '900', letterSpacing: 0.8 },
  repairChanceText: { color: colors.ink, fontSize: 11, fontWeight: '700' },

  dealerSection: { alignItems: 'center', marginTop: spacing.md },
  dealerAvatar: { width: 64, height: 64, borderRadius: 32, backgroundColor: '#475569', alignItems: 'center', justifyContent: 'center', marginBottom: spacing.sm, borderWidth: 3, borderColor: colors.surface },
  dealerTitle: { fontSize: 16, fontWeight: '900', color: colors.ink, marginBottom: spacing.md },
  
  offerBox: { backgroundColor: colors.surface, width: '100%', padding: spacing.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, alignItems: 'center' },
  chatBubble: { fontSize: 14, color: colors.text, fontStyle: 'italic', textAlign: 'center', lineHeight: 22, marginBottom: spacing.lg },
  
  offerPrice: { fontSize: 32, fontWeight: '900', color: colors.brandBlue, marginBottom: spacing.lg },

  actions: { flexDirection: 'row', width: '100%', gap: spacing.md },
  actionsVertical: { width: '100%', gap: spacing.md },
  
  btn: { height: 48, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.md, borderWidth: 1 },
  btnPrimary: { flex: 1, backgroundColor: colors.brandBlue, borderColor: colors.brandBlue },
  btnPrimaryText: { color: colors.surface, fontSize: 14, fontWeight: '800' },
  btnSecondary: { flex: 1, backgroundColor: colors.surface, borderColor: colors.border },
  btnSecondaryText: { color: colors.ink, fontSize: 14, fontWeight: '800' },
  btnRisk: { width: '100%', backgroundColor: colors.danger, borderColor: colors.danger },
  btnRiskText: { color: colors.surface, fontSize: 14, fontWeight: '800' },
  riskHint: { fontSize: 11, color: colors.subtle, textAlign: 'center', marginTop: -8 },
  
  btnDisabled: { opacity: 0.5 },
});
