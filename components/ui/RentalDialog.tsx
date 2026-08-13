import { useMemo, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useMutation, useQuery } from 'convex/react';

import { colors, spacing } from '@/constants/theme';
import { api } from '@/convex/_generated/api';
import { formatPrice } from '@/data/mock';

const DAY = 24 * 60 * 60 * 1000;
const WEEKDAYS = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'];
const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const dayFloor = (ms: number) => Math.floor(ms / DAY) * DAY;

function monthGrid(year: number, month: number) {
  const first = new Date(Date.UTC(year, month, 1));
  const startWeekday = (first.getUTCDay() + 6) % 7; // Pazartesi = 0
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const cells: (number | null)[] = Array.from({ length: startWeekday }, () => null);
  for (let d = 1; d <= daysInMonth; d += 1) cells.push(Date.UTC(year, month, d));
  return cells;
}

export function RentalDialog({ visible, listingGameId, unitPrice, unitLabel = 'gün', onClose }: { visible: boolean; listingGameId: string; unitPrice: number; unitLabel?: string; onClose: () => void }) {
  const booked = useQuery(api.rentals.forListing, visible ? { listingGameId } : 'skip') ?? [];
  const request = useMutation(api.rentals.request);
  const [startDate, setStartDate] = useState<number | null>(null);
  const [days, setDays] = useState(1);
  const [monthOffset, setMonthOffset] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const today = dayFloor(Date.now());
  const base = new Date();
  const view = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + monthOffset, 1));
  const cells = useMemo(() => monthGrid(view.getUTCFullYear(), view.getUTCMonth()), [view.getUTCFullYear(), view.getUTCMonth()]);

  const isBooked = (ms: number) => booked.some((b) => ms >= b.startDate && ms < b.endDate);
  const rangeConflict = useMemo(() => {
    if (!startDate) return false;
    const end = startDate + days * DAY;
    return booked.some((b) => startDate < b.endDate && end > b.startDate);
  }, [startDate, days, booked]);

  const total = days * unitPrice;
  // Depozito: sunucudaki formülle aynı (günlük × 4, 10.000–200.000 ₺). Onayda bloke edilir, temiz iadede geri döner.
  const deposit = Math.max(10_000, Math.min(200_000, Math.round((unitPrice * 4) / 500) * 500));

  const submit = async () => {
    if (!startDate) { setError('Başlangıç günü seçin.'); return; }
    setBusy(true); setError('');
    try { await request({ listingGameId, startDate, days }); onClose(); setStartDate(null); setDays(1); }
    catch (e) { setError(e instanceof Error ? e.message : 'Talep gönderilemedi.'); }
    finally { setBusy(false); }
  };

  const fmtDate = (ms: number) => { const d = new Date(ms); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`; };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <Text style={styles.title}>Kiralama Tarihi Seç</Text>
          <View style={styles.monthBar}>
            <Pressable accessibilityLabel="Önceki ay" disabled={monthOffset <= 0} onPress={() => setMonthOffset((m) => Math.max(0, m - 1))}><Text style={[styles.navArrow, monthOffset <= 0 && styles.navDisabled]}>‹</Text></Pressable>
            <Text style={styles.monthLabel}>{MONTHS[view.getUTCMonth()]} {view.getUTCFullYear()}</Text>
            <Pressable accessibilityLabel="Sonraki ay" disabled={monthOffset >= 3} onPress={() => setMonthOffset((m) => Math.min(3, m + 1))}><Text style={[styles.navArrow, monthOffset >= 3 && styles.navDisabled]}>›</Text></Pressable>
          </View>
          <View style={styles.weekRow}>{WEEKDAYS.map((w) => <Text key={w} style={styles.weekday}>{w}</Text>)}</View>
          <View style={styles.grid}>
            {cells.map((ms, i) => {
              if (ms === null) return <View key={`e${i}`} style={styles.cell} />;
              const past = ms < today;
              const bookedDay = isBooked(ms);
              const disabled = past || bookedDay;
              const selected = startDate !== null && ms >= startDate && ms < startDate + days * DAY;
              return (
                <Pressable key={ms} accessibilityLabel={`${fmtDate(ms)} seç`} disabled={disabled} onPress={() => { setStartDate(ms); setError(''); }} style={[styles.cell, selected && styles.cellSelected, disabled && styles.cellDisabled]}>
                  <Text style={[styles.cellText, selected && styles.cellTextSelected, disabled && styles.cellTextDisabled]}>{new Date(ms).getUTCDate()}</Text>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.daysRow}>
            <Text style={styles.daysLabel}>SÜRE</Text>
            <View style={styles.stepper}>
              <Pressable accessibilityLabel="Gün azalt" onPress={() => setDays((d) => Math.max(1, d - 1))} style={styles.stepBtn}><Text style={styles.stepText}>−</Text></Pressable>
              <Text style={styles.daysValue}>{days} {unitLabel}</Text>
              <Pressable accessibilityLabel="Gün artır" onPress={() => setDays((d) => Math.min(60, d + 1))} style={styles.stepBtn}><Text style={styles.stepText}>+</Text></Pressable>
            </View>
          </View>

          <View style={styles.summary}>
            <Text style={styles.summaryLine}>{startDate ? `${fmtDate(startDate)} → ${fmtDate(startDate + days * DAY)}` : 'Tarih seçilmedi'}</Text>
            <View style={styles.totalRow}><Text style={styles.totalLabel}>Toplam ({days} {unitLabel} × {formatPrice(unitPrice)})</Text><Text style={styles.totalValue}>{formatPrice(total)}</Text></View>
            <View style={styles.depositRow}><Text style={styles.depositLabel}>+ Depozito (bloke, temiz iadede geri)</Text><Text style={styles.depositValue}>{formatPrice(deposit)}</Text></View>
          </View>

          {rangeConflict ? <Text style={styles.error}>Seçilen aralıkta dolu gün var. Farklı tarih/süre seçin.</Text> : null}
          {error ? <Text style={styles.error}>{error}</Text> : null}

          <View style={styles.actions}>
            <Pressable accessibilityLabel="Vazgeç" onPress={onClose} style={[styles.button, styles.cancel]}><Text style={styles.cancelText}>Vazgeç</Text></Pressable>
            <Pressable accessibilityLabel="Kiralama talebi gönder" disabled={busy || !startDate || rangeConflict} onPress={submit} style={[styles.button, styles.ok, (!startDate || rangeConflict) && styles.okDisabled]}><Text style={styles.okText}>{busy ? '…' : 'Talep Gönder'}</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { width: '100%', maxWidth: 420, padding: spacing.lg, borderTopWidth: 3, borderTopColor: colors.primary, backgroundColor: colors.surface },
  title: { color: colors.ink, fontSize: 15, fontWeight: '900', marginBottom: spacing.sm },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: spacing.sm },
  navArrow: { color: colors.brandBlue, fontSize: 22, fontWeight: '900', paddingHorizontal: spacing.md },
  navDisabled: { color: colors.border },
  monthLabel: { color: colors.ink, fontSize: 12, fontWeight: '800' },
  weekRow: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: colors.muted, fontSize: 8, fontWeight: '800' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, height: 38, alignItems: 'center', justifyContent: 'center' },
  cellSelected: { backgroundColor: colors.brandBlue },
  cellDisabled: {},
  cellText: { color: colors.text, fontSize: 11, fontWeight: '700' },
  cellTextSelected: { color: colors.surface, fontWeight: '900' },
  cellTextDisabled: { color: '#D0D0D0', textDecorationLine: 'line-through' },
  daysRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: spacing.md },
  daysLabel: { color: colors.muted, fontSize: 9, fontWeight: '900', letterSpacing: 0.6 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  stepBtn: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.brandBlue },
  stepText: { color: colors.brandBlue, fontSize: 18, fontWeight: '900' },
  daysValue: { color: colors.ink, fontSize: 13, fontWeight: '800', minWidth: 54, textAlign: 'center' },
  summary: { marginTop: spacing.md, padding: spacing.md, backgroundColor: '#F4F8FA' },
  summaryLine: { color: colors.text, fontSize: 10, fontWeight: '700' },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: spacing.sm },
  totalLabel: { color: colors.muted, fontSize: 9 },
  totalValue: { color: colors.brandBlue, fontSize: 16, fontWeight: '900' },
  depositRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 },
  depositLabel: { color: colors.subtle, fontSize: 8 },
  depositValue: { color: colors.muted, fontSize: 10, fontWeight: '800' },
  error: { color: colors.danger, fontSize: 9, marginTop: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md },
  button: { flex: 1, height: 46, alignItems: 'center', justifyContent: 'center' },
  cancel: { borderWidth: 1, borderColor: colors.border },
  cancelText: { color: colors.muted, fontSize: 11, fontWeight: '700' },
  ok: { backgroundColor: colors.brandBlue },
  okDisabled: { opacity: 0.5 },
  okText: { color: colors.surface, fontSize: 11, fontWeight: '900' },
});
