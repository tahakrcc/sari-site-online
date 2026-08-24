import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedTextInput as TextInput } from '@/components/ui/LocalizedTextInput';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon';
import { AdminSection, AdminShell, AdminStat } from '@/components/admin/AdminShell';
import { VehiclePhoto } from '@/components/ui/VehiclePhoto';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { roleLabel } from '@/shared/roles';
import { usePlayerStore } from '@/store/player';
import {
  useAdminPanelMutations,
  useAdminCatalogOptions,
  useAdminPlayerGarage,
  useAdminPlayerDetail,
  useAdminPlayerTransactions,
} from '@/hooks/api';

const QUICK_CASH = [100_000, 500_000, 1_000_000, 5_000_000];
const QUICK_XP = [500, 2_000, 10_000];

// Tek oyuncunun tam yönetimi: hesap dökümü, bakiye/XP/seviye müdahalesi,
// araç hediyesi ve rol değişimi. Her işlem denetim günlüğüne yazılır.
export default function AdminPlayerScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const detail = useAdminPlayerDetail(id);
  const myRole = usePlayerStore((state) => state.player.role);
  const { grantCash, grantXp, setLevel, addVehicleToGarage, archiveGarageVehicle, setRole, banPlayer } = useAdminPanelMutations();

  const [cash, setCash] = useState('');
  const [xp, setXp] = useState('');
  const [level, setLevelInput] = useState('');
  const [note, setNote] = useState('');
  const [banReason, setBanReason] = useState('');
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const garage = useAdminPlayerGarage(id);
  const purchases = useAdminPlayerTransactions(id, 'buyer');
  const sales = useAdminPlayerTransactions(id, 'seller');
  const catalog = useAdminCatalogOptions();

  if (detail === undefined) return <AdminShell title="Oyuncu" loading />;
  if (detail === null) return <AdminShell title="Oyuncu" denied />;

  const run = async (label: string, action: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(true);
    try {
      await action();
      Alert.alert('İşlem tamamlandı', `${label} uygulandı ve denetim günlüğüne kaydedildi.`);
      setNote('');
    } catch (error) {
      Alert.alert('İşlem yapılamadı', error instanceof Error ? error.message : 'Beklenmeyen bir hata oluştu.');
    } finally {
      setBusy(false);
    }
  };

  const applyCash = (amount: number) => {
    if (!Number.isFinite(amount) || amount === 0) return;
    Alert.alert(
      amount > 0 ? 'Bakiye ekle' : 'Bakiye kes',
      `${detail.account.displayName} hesabına ${formatPrice(amount)} işlenecek. Onaylıyor musun?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Onayla',
          onPress: () => void run('Bakiye işlemi', async () => {
            await grantCash({ playerId: detail.account.id, amount, note: note || undefined });
            setCash('');
          }),
        },
      ],
    );
  };

  const applyXpAmount = (amount: number) => {
    if (!Number.isFinite(amount) || amount <= 0) return;
    void run('XP hediyesi', async () => {
      await grantXp({ playerId: detail.account.id, amount, note: note || undefined });
      setXp('');
    });
  };

  const applyLevel = () => {
    const value = Number(level);
    if (!Number.isFinite(value) || value < 1) return Alert.alert('Geçersiz seviye', '1 ile 100 arasında bir seviye gir.');
    Alert.alert(
      'Seviye ayarla',
      `${detail.account.displayName} oyuncusunun seviyesi ${value} yapılacak. XP bu seviyenin eşiğine ayarlanır. Onaylıyor musun?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Onayla',
          onPress: () => void run('Seviye ayarı', async () => {
            await setLevel({ playerId: detail.account.id, level: value, note: note || undefined });
            setLevelInput('');
          }),
        },
      ],
    );
  };

  const applyRole = () => {
    if (myRole !== 'owner') return Alert.alert('Yetki gerekli', 'Rol yönetimi yalnızca owner hesabına açıktır.');
    if (note.trim().length < 3) return Alert.alert('İşlem nedeni gerekli', 'Rol değişikliği için en az 3 karakterlik bir neden yazın.');
    const nextRole = detail.account.role === 'admin' ? 'player' : 'admin';
    Alert.alert(
      'Rol değiştir',
      `${detail.account.displayName} hesabı "${nextRole === 'admin' ? 'admin' : 'oyuncu'}" yapılacak. Onaylıyor musun?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Onayla',
          onPress: () => void run('Rol değişikliği', () => setRole({ playerId: detail.account.id, role: nextRole, reason: note.trim() })),
        },
      ],
    );
  };

  const applyBan = (hours: number, label: string) => {
    if (!banReason) return Alert.alert('Hata', 'Uzaklaştırma sebebi girmelisiniz.');
    Alert.alert(
      'Oyuncuyu Uzaklaştır',
      `${detail.account.displayName} oyuncusu ${label} uzaklaştırılacak. Aktif ilanları kapatılacak. Onaylıyor musun?`,
      [
        { text: 'Vazgeç', style: 'cancel' },
        {
          text: 'Onayla',
          style: 'destructive',
          onPress: () => void run('Ban', async () => {
            await banPlayer({ playerId: detail.account.id, durationHours: hours, reason: banReason });
            setBanReason('');
          }),
        },
      ],
    );
  };

  const applyVehicle = (catalogId: string, label: string, defaultYear?: number) => {
    if (note.trim().length < 3) return Alert.alert('İşlem nedeni gerekli', 'Araç eklemek için en az 3 karakterlik neden yazın.');
    const year = defaultYear ?? new Date().getFullYear();
    Alert.alert('Yeni araç üret', `${label} modelinden ${year} araç üretilip ${detail.account.displayName} garajına eklenecek. Onaylıyor musun?`, [
      { text: 'Vazgeç', style: 'cancel' },
      {
        text: 'Onayla',
        onPress: () => void run('Araç hediyesi', async () => {
          await addVehicleToGarage({ playerId: detail.account.id, catalogId: catalogId as never, year, mileage: 0, trim: 'Standart', color: 'black', colorName: 'Siyah', reason: note.trim(), idempotencyKey: crypto.randomUUID() });
          setPickerOpen(false);
        }),
      },
    ]);
  };

  const archiveVehicle = (vehicleGameId: string, label: string) => {
    if (note.trim().length < 3) return Alert.alert('İşlem nedeni gerekli', 'Aracı kaldırmak için en az 3 karakterlik neden yazın.');
    Alert.alert('Aracı arşivle', `${label} oyuncunun garajından kaldırılıp admin arşivine taşınacak.`, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Arşivle', style: 'destructive', onPress: () => void run('Araç kaldırma', () => archiveGarageVehicle({ playerId: detail.account.id, vehicleGameId, reason: note.trim(), idempotencyKey: crypto.randomUUID() })) },
    ]);
  };

  return (
    <AdminShell title={detail.account.displayName}>
      <AdminSection title="Hesap" hint={`@${detail.account.username} · ${detail.account.city} · Katılım ${new Date(detail.account.createdAt).toLocaleDateString('tr-TR')}`}>
        <View style={styles.statRow}>
          <AdminStat label="BAKİYE" value={formatPrice(detail.wallet.balance)} accent />
          <AdminStat label="KULLANILABİLİR" value={formatPrice(detail.wallet.available)} />
          <AdminStat label="SEVİYE" value={`${detail.progress.level} · ${detail.progress.levelTitle}`} />
          <AdminStat label="XP" value={`${detail.progress.xp}`} />
          <AdminStat label="ROL" value={roleLabel(detail.account.role)} />
          <AdminStat label="DURUM" value={detail.account.status} />
        </View>
        <View style={styles.statRow}>
          <AdminStat label="SATIŞ" value={`${detail.stats.saleCount}`} />
          <AdminStat label="ALIM" value={`${detail.stats.purchaseCount}`} />
          <AdminStat label="İŞLEM HACMİ" value={formatPrice(detail.stats.totalTradeVolume)} />
          <AdminStat label="TOPLAM KÂR" value={formatPrice(detail.stats.totalProfit)} />
          <AdminStat label="İTİBAR" value={`${detail.stats.rating.toFixed(1)} (${detail.stats.reviewCount})`} />
          <AdminStat label="TAKİPÇİ" value={`${detail.stats.followerCount}`} />
        </View>
        {detail.gallery ? <Text style={styles.galleryLine}>Galeri: {detail.gallery.name}</Text> : null}
      </AdminSection>

      <AdminSection title="İşlem notu" hint="Aşağıdaki tüm müdahalelerle birlikte denetim günlüğüne kaydedilir (isteğe bağlı).">
        <TextInput
          accessibilityLabel="İşlem notu"
          value={note}
          onChangeText={setNote}
          placeholder="Örn. destek talebi #123 telafisi"
          placeholderTextColor={colors.subtle}
          style={styles.input}
        />
      </AdminSection>

      <AdminSection title="Bakiye" hint="Negatif tutar girerek kesinti de yapabilirsin. Bakiye sıfırın altına düşmez.">
        <View style={styles.chipRow}>
          {QUICK_CASH.map((amount) => (
            <Pressable key={amount} accessibilityLabel={`${formatPrice(amount)} ekle`} disabled={busy} onPress={() => applyCash(amount)} style={[styles.chip, busy && styles.disabled]}>
              <Text style={styles.chipText}>+{formatPrice(amount)}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inlineRow}>
          <TextInput
            accessibilityLabel="Özel bakiye tutarı"
            value={cash}
            onChangeText={(text) => setCash(text.replace(/[^0-9-]/g, ''))}
            keyboardType="numbers-and-punctuation"
            placeholder="Özel tutar (ör. -250000)"
            placeholderTextColor={colors.subtle}
            style={[styles.input, styles.inlineInput]}
          />
          <Pressable accessibilityLabel="Özel tutarı uygula" disabled={busy || !cash} onPress={() => applyCash(Number(cash))} style={[styles.applyButton, (busy || !cash) && styles.disabled]}>
            <Text style={styles.applyText}>UYGULA</Text>
          </Pressable>
        </View>
      </AdminSection>

      <AdminSection title="XP ve seviye" hint="XP verildiğinde seviye, çerçeve ve avatar kilitleri otomatik güncellenir.">
        <View style={styles.chipRow}>
          {QUICK_XP.map((amount) => (
            <Pressable key={amount} accessibilityLabel={`${amount} XP ver`} disabled={busy} onPress={() => applyXpAmount(amount)} style={[styles.chip, busy && styles.disabled]}>
              <Text style={styles.chipText}>+{amount} XP</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.inlineRow}>
          <TextInput
            accessibilityLabel="Özel XP tutarı"
            value={xp}
            onChangeText={(text) => setXp(text.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder="Özel XP"
            placeholderTextColor={colors.subtle}
            style={[styles.input, styles.inlineInput]}
          />
          <Pressable accessibilityLabel="XP uygula" disabled={busy || !xp} onPress={() => applyXpAmount(Number(xp))} style={[styles.applyButton, (busy || !xp) && styles.disabled]}>
            <Text style={styles.applyText}>VER</Text>
          </Pressable>
        </View>
        <View style={styles.inlineRow}>
          <TextInput
            accessibilityLabel="Hedef seviye"
            value={level}
            onChangeText={(text) => setLevelInput(text.replace(/[^0-9]/g, ''))}
            keyboardType="number-pad"
            placeholder={`Seviye ayarla (1-${detail.progress.maxLevel})`}
            placeholderTextColor={colors.subtle}
            style={[styles.input, styles.inlineInput]}
          />
          <Pressable accessibilityLabel="Seviyeyi ayarla" disabled={busy || !level} onPress={applyLevel} style={[styles.applyButton, (busy || !level) && styles.disabled]}>
            <Text style={styles.applyText}>AYARLA</Text>
          </Pressable>
        </View>
      </AdminSection>

      <AdminSection title={`Garaj · ${garage.results.length} araç`} hint="Aktif araçlar sayfalıdır; kaldırma işlemi hard delete değil admin arşividir.">
        {garage.results.map((vehicle) => (
          <Pressable
            key={vehicle.id}
            accessibilityLabel={`${vehicle.brand} ${vehicle.model} aracını aç`}
            onPress={() => router.push(`/vehicle/${vehicle.id}`)}
            style={styles.vehicleRow}
          >
            <View style={styles.vehicleCopy}>
              <Text style={styles.vehicleTitle} numberOfLines={1}>{vehicle.brand} {vehicle.model} {vehicle.trim}</Text>
              <Text style={styles.vehicleMeta}>{vehicle.year} · {vehicle.id}</Text>
              <Text style={styles.vehicleValue}>{formatPrice(vehicle.marketValue)}</Text>
            </View>
            <Pressable onPress={() => archiveVehicle(vehicle.id, `${vehicle.brand} ${vehicle.model}`)}><Text style={{ color: colors.danger, fontSize: 8, fontWeight: '900' }}>KALDIR</Text></Pressable>
          </Pressable>
        ))}
        {garage.results.length === 0 ? <Text style={styles.empty}>Garaj boş.</Text> : null}
        {garage.status === 'CanLoadMore' ? <Pressable onPress={() => garage.loadMore(30)} style={styles.secondaryButton}><Text style={styles.secondaryText}>DAHA FAZLA</Text></Pressable> : null}

        <Pressable accessibilityLabel="Araç hediye et" onPress={() => setPickerOpen((open) => !open)} style={styles.secondaryButton}>
          <AppIcon name="add" size={15} color={colors.brandBlue} />
          <Text style={styles.secondaryText}>{pickerOpen ? 'Araç seçimini kapat' : 'Sistem havuzundan araç hediye et'}</Text>
        </Pressable>

        {pickerOpen ? (
          <View style={styles.picker}>
            <TextInput
              accessibilityLabel="Araç ekleme nedeni"
              value={note}
              onChangeText={setNote}
              placeholder="Zorunlu işlem nedeni"
              placeholderTextColor={colors.subtle}
              style={styles.input}
            />
            {(catalog ?? []).map((vehicle) => (
              <Pressable
                key={vehicle.id}
                accessibilityLabel={`${vehicle.brand} ${vehicle.model} aracını hediye et`}
                disabled={busy}
                onPress={() => applyVehicle(vehicle.id, `${vehicle.brand} ${vehicle.model}`, vehicle.years[0])}
                style={[styles.pickerRow, busy && styles.disabled]}
              >
                <View style={styles.pickerCopy}>
                  <Text style={styles.vehicleTitle} numberOfLines={1}>{vehicle.brand} {vehicle.model}</Text>
                  <Text style={styles.vehicleMeta}>{vehicle.category} · {vehicle.years.join(', ') || 'Güncel yıl'}</Text>
                </View>
              </Pressable>
            ))}
            {catalog && catalog.length === 0 ? <Text style={styles.empty}>Katalog modeli bulunamadı.</Text> : null}
          </View>
        ) : null}
      </AdminSection>

      <AdminSection title="Son işlemler">
        {[...purchases.results, ...sales.results].sort((a, b) => b.completedAt - a.completedAt).map((tx) => (
          <View key={tx.id} style={styles.txRow}>
            <Text style={[styles.txRole, tx.buyer.id === detail.account.id ? styles.txBuy : styles.txSell]}>
              {tx.buyer.id === detail.account.id ? 'ALDI' : 'SATTI'}
            </Text>
            <Text style={styles.txBody} numberOfLines={1}>{tx.vehicleGameId} · {tx.seller.name} → {tx.buyer.name}</Text>
            <Text style={styles.txPrice}>{formatPrice(tx.price)}</Text>
          </View>
        ))}
        {purchases.results.length + sales.results.length === 0 ? <Text style={styles.empty}>Henüz işlem yok.</Text> : null}
      </AdminSection>

      <AdminSection title="Bu oyuncuya yapılan yönetici işlemleri">
        {detail.adminHistory.map((entry) => (
          <View key={entry.id} style={styles.txRow}>
            <Text style={styles.auditAction}>{entry.action}</Text>
            <Text style={styles.txBody} numberOfLines={1}>
              {entry.adminName}
              {entry.amount !== undefined ? ` · ${entry.amount}` : ''}
              {entry.detail ? ` · ${entry.detail}` : ''}
              {entry.note ? ` · ${entry.note}` : ''}
            </Text>
            <Text style={styles.auditDate}>{new Date(entry.createdAt).toLocaleDateString('tr-TR')}</Text>
          </View>
        ))}
        {detail.adminHistory.length === 0 ? <Text style={styles.empty}>Bu oyuncuya henüz müdahale yapılmadı.</Text> : null}
      </AdminSection>

      <AdminSection title="Uzaklaştırma (Ban) & Ceza" hint="Banlanan oyuncu oyuna girebilir ancak mesaj atamaz, alım satım yapamaz.">
        {detail.account.bannedUntil && detail.account.bannedUntil > Date.now() ? (
          <View style={[styles.txRow, { backgroundColor: '#FFF5F5', padding: spacing.sm, borderWidth: 1, borderColor: '#E8BABA', marginBottom: spacing.md }]}>
            <AppIcon name="warning" size={16} color={colors.danger} />
            <Text style={{ fontSize: 11, color: colors.danger, fontWeight: '700', marginLeft: spacing.xs }}>
              Bu hesap {detail.account.bannedUntil > Date.now() + 10 * 365 * 24 * 60 * 60 * 1000 ? 'SÜRESİZ' : new Date(detail.account.bannedUntil).toLocaleString('tr-TR') + ' tarihine kadar'} uzaklaştırılmış. Neden: {detail.account.banReason}
            </Text>
          </View>
        ) : null}

        <TextInput
          accessibilityLabel="Ban Nedeni"
          value={banReason}
          onChangeText={setBanReason}
          placeholder="Uzaklaştırma nedenini yazın..."
          placeholderTextColor={colors.subtle}
          style={[styles.input, { marginBottom: spacing.sm }]}
        />
        <View style={styles.chipRow}>
          <Pressable accessibilityLabel="1 Gün" disabled={busy} onPress={() => applyBan(24, '1 Gün')} style={[styles.chip, { borderColor: colors.danger, backgroundColor: '#FFF5F5' }, busy && styles.disabled]}>
            <Text style={[styles.chipText, { color: colors.danger }]}>1 GÜN</Text>
          </Pressable>
          <Pressable accessibilityLabel="3 Gün" disabled={busy} onPress={() => applyBan(72, '3 Gün')} style={[styles.chip, { borderColor: colors.danger, backgroundColor: '#FFF5F5' }, busy && styles.disabled]}>
            <Text style={[styles.chipText, { color: colors.danger }]}>3 GÜN</Text>
          </Pressable>
          <Pressable accessibilityLabel="1 Hafta" disabled={busy} onPress={() => applyBan(168, '1 Hafta')} style={[styles.chip, { borderColor: colors.danger, backgroundColor: '#FFF5F5' }, busy && styles.disabled]}>
            <Text style={[styles.chipText, { color: colors.danger }]}>1 HAFTA</Text>
          </Pressable>
          <Pressable accessibilityLabel="Sınırsız" disabled={busy} onPress={() => applyBan(0, 'Sınırsız')} style={[styles.chip, { borderColor: colors.danger, backgroundColor: '#FFF5F5' }, busy && styles.disabled]}>
            <Text style={[styles.chipText, { color: colors.danger }]}>SINIRSIZ</Text>
          </Pressable>
        </View>
      </AdminSection>

      {myRole === 'owner' ? (
        <AdminSection title="Rol" hint="Yalnızca owner rol değiştirebilir. İşlem nedeni zorunludur; hedefin tüm oturumları kapatılır.">
          {detail.account.role === 'owner' ? (
            <Text style={styles.empty}>Owner hesabı bu ekrandan değiştirilemez.</Text>
          ) : (
            <Pressable accessibilityLabel="Rolü değiştir" disabled={busy || note.trim().length < 3} onPress={applyRole} style={[styles.roleButton, (busy || note.trim().length < 3) && styles.disabled]}>
              <AppIcon name="shield" size={15} color={colors.surface} />
              <Text style={styles.roleText}>
                {detail.account.role === 'admin' ? 'Admin yetkisini kaldır' : 'Admin yetkisi ver'}
              </Text>
            </Pressable>
          )}
        </AdminSection>
      ) : null}
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  galleryLine: { color: colors.brandBlue, fontSize: 10, fontWeight: '800', marginTop: spacing.sm },
  input: { minHeight: 44, paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, color: colors.text, fontSize: 11 },
  inlineRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  inlineInput: { flex: 1 },
  applyButton: { minWidth: 84, height: 44, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.brandBlue },
  applyText: { color: colors.surface, fontSize: 10, fontWeight: '900' },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { minHeight: 36, justifyContent: 'center', paddingHorizontal: spacing.md, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F1F7FA' },
  chipText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  disabled: { opacity: 0.5 },
  vehicleRow: { minHeight: 74, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  vehicleCanvas: { width: 96, height: 62, overflow: 'hidden', backgroundColor: '#E9EBEE' },
  canvasFill: { width: '100%', height: '100%' },
  vehicleCopy: { flex: 1, minWidth: 0, marginLeft: spacing.md },
  vehicleTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  vehicleMeta: { color: colors.muted, fontSize: 8, marginTop: 3 },
  vehicleValue: { color: colors.brandBlue, fontSize: 10, fontWeight: '900', marginTop: 3 },
  secondaryButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.brandBlue, backgroundColor: '#F2F8FA' },
  secondaryText: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  picker: { gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F7FBFC' },
  pickerRow: { minHeight: 48, flexDirection: 'row', alignItems: 'center', padding: spacing.sm, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  pickerCopy: { flex: 1, minWidth: 0 },
  pickerPrice: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  txRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  txRole: { width: 46, fontSize: 7, fontWeight: '900' },
  txBuy: { color: colors.brandBlue },
  txSell: { color: colors.success },
  txBody: { flex: 1, color: colors.text, fontSize: 9 },
  txPrice: { color: colors.ink, fontSize: 9, fontWeight: '900' },
  auditAction: { width: 92, color: colors.primaryDark, fontSize: 7, fontWeight: '900' },
  auditDate: { color: colors.subtle, fontSize: 8 },
  roleButton: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, backgroundColor: colors.ink },
  roleText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
  empty: { color: colors.muted, fontSize: 10, textAlign: 'center', paddingVertical: spacing.md },
});
