import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon, AppIconName } from '@/components/ui/AppIcon';
import { colors, radius, spacing } from '@/constants/theme';
import { compareInspection, ComparisonItem, ComparisonStatus, InspectionConditionInput } from '@/lib/inspectionComparison';
import type { SellerVehicleDeclaration } from '@/types/market';

type Props = {
  declaration?: SellerVehicleDeclaration;
  condition: InspectionConditionInput;
  listingMileage?: number;
  // Araç kategorisi (araba, motosiklet, atv, tekne...). Karşılaştırılan parçalar buna göre belirlenir.
  category?: string;
  // Varsayılan kapalı; kötü fark varsa otomatik açık başlatmak için true verilebilir.
  defaultOpen?: boolean;
};

const statusColor: Record<ComparisonStatus, string> = {
  worse: colors.danger,
  better: colors.success,
  match: colors.success,
  unknown: colors.primaryDark,
};
const statusIcon: Record<ComparisonStatus, AppIconName> = {
  worse: 'warning',
  better: 'verified',
  match: 'verified',
  unknown: 'info',
};
const statusTag: Record<ComparisonStatus, string> = {
  worse: 'BEYANDAN KÖTÜ',
  better: 'BEYANDAN İYİ',
  match: 'UYUMLU',
  unknown: 'BELİRTİLMEMİŞ',
};

// Satıcı beyanı ↔ ekspertiz karşılaştırması. Kullanıcı dostu, açılır/kapanır.
// Fark varsa görsel + yazılı gösterir; fark yoksa "tam uyumlu" der.
export function InspectionComparison({ declaration, condition, listingMileage, category, defaultOpen }: Props) {
  const result = useMemo(
    () => compareInspection(declaration, condition, listingMileage, category),
    [declaration, condition, listingMileage, category],
  );
  const [open, setOpen] = useState(defaultOpen ?? result.worseCount > 0);

  if (!result.hasDeclaration) {
    return (
      <View style={styles.infoBox}>
        <AppIcon name="info" size={16} color={colors.brandBlue} />
        <Text style={styles.infoText}>
          Bu ilanda satıcı beyanı bulunmuyor, bu yüzden beyan–ekspertiz karşılaştırması yapılamıyor.
          Yukarıdaki rapor aracın bağımsız gerçek durumunu gösterir.
        </Text>
      </View>
    );
  }

  const tone: 'danger' | 'warning' | 'success' = result.worseCount > 0 ? 'danger' : result.betterCount > 0 || result.differences.length > 0 ? 'warning' : 'success';
  const headTone = tone === 'danger' ? styles.headDanger : tone === 'warning' ? styles.headWarning : styles.headSuccess;
  const headIcon: AppIconName = tone === 'success' ? 'verified' : 'warning';
  const headIconColor = tone === 'danger' ? colors.danger : tone === 'warning' ? colors.primaryDark : colors.success;
  const summary =
    result.worseCount > 0
      ? `Beyan ile ekspertiz arasında ${result.worseCount} önemli fark var`
      : result.differences.length > 0
        ? `${result.differences.length} küçük fark var — araç beyandan daha iyi`
        : 'Beyan ile ekspertiz tam uyumlu — fark yok';

  // Farklar önce (kötüler en üstte), sonra uyumlu kalemler.
  const sortWeight = (item: ComparisonItem) => ({ worse: 0, unknown: 1, better: 2, match: 3 })[item.status];
  const rows = [...result.items].sort((a, b) => sortWeight(a) - sortWeight(b));

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`Beyan ve ekspertiz karşılaştırması. ${summary}. ${open ? 'Kapat' : 'Aç'}`}
        onPress={() => setOpen((v) => !v)}
        style={[styles.head, headTone]}
      >
        <AppIcon name={headIcon} size={20} color={headIconColor} />
        <View style={styles.headCopy}>
          <Text style={styles.headTitle}>Beyan ↔ Ekspertiz Karşılaştırması</Text>
          <Text style={[styles.headSummary, { color: headIconColor }]}>{summary}</Text>
        </View>
        <AppIcon name={open ? 'down' : 'right'} size={18} color={colors.muted} />
      </Pressable>

      {open ? (
        <View style={styles.body}>
          {result.worseCount > 0 ? (
            <View style={styles.warnBanner}>
              <AppIcon name="warning" size={16} color={colors.danger} />
              <Text style={styles.warnBannerText}>
                Aşağıdaki kalemlerde ilan beyanı gerçek durumdan iyi görünüyor. Satın almadan önce dikkatle değerlendir.
              </Text>
            </View>
          ) : result.differences.length === 0 ? (
            <View style={styles.okBanner}>
              <AppIcon name="verified" size={16} color={colors.success} />
              <Text style={styles.okBannerText}>
                Satıcının ilandaki tüm beyanları ekspertizle birebir uyumlu. Beyan dışı gizli bir durum tespit edilmedi.
              </Text>
            </View>
          ) : null}

          {rows.map((item) => (
            <ComparisonRow key={item.key} item={item} />
          ))}

          <View style={styles.footerLine}>
            <Text style={styles.footerText}>
              {result.matchCount} kalem uyumlu · {result.worseCount} kötü fark · {result.betterCount} olumlu fark
            </Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function ComparisonRow({ item }: { item: ComparisonItem }) {
  const color = statusColor[item.status];
  const isDiff = item.status !== 'match';
  return (
    <View style={[styles.row, isDiff && { borderLeftColor: color, borderLeftWidth: 3 }]}>
      <View style={styles.rowHead}>
        <AppIcon name={statusIcon[item.status]} size={15} color={color} />
        <Text style={styles.rowLabel}>{item.label}</Text>
        <Text style={[styles.rowTag, { color }]}>{statusTag[item.status]}</Text>
      </View>
      <View style={styles.rowValues}>
        <View style={styles.rowValueCol}>
          <Text style={styles.rowValueCaption}>İLAN BEYANI</Text>
          <Text style={styles.rowDeclared}>{item.declared}</Text>
        </View>
        <AppIcon name="right" size={13} color={colors.subtle} />
        <View style={styles.rowValueCol}>
          <Text style={styles.rowValueCaption}>EKSPERTİZ</Text>
          <Text style={[styles.rowActual, { color }]}>{item.actual}</Text>
        </View>
      </View>
      {item.explanation ? <Text style={styles.rowExplain}>{item.explanation}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.surface },
  infoBox: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderWidth: 1, borderColor: '#CADCE5', borderRadius: radius.md, backgroundColor: '#F4F8FA' },
  infoText: { flex: 1, color: colors.muted, fontSize: 10, lineHeight: 15 },

  head: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md },
  headDanger: { backgroundColor: '#FCF0F0' },
  headWarning: { backgroundColor: '#FFF7EC' },
  headSuccess: { backgroundColor: colors.successSoft },
  headCopy: { flex: 1 },
  headTitle: { color: colors.ink, fontSize: 12, fontWeight: '900' },
  headSummary: { fontSize: 10, fontWeight: '800', marginTop: 2 },

  body: { padding: spacing.md, gap: spacing.sm },
  warnBanner: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: '#E8BABA', backgroundColor: '#FFF5F5', borderRadius: radius.sm },
  warnBannerText: { flex: 1, color: colors.danger, fontSize: 10, lineHeight: 15, fontWeight: '600' },
  okBanner: { flexDirection: 'row', gap: spacing.sm, padding: spacing.sm, borderWidth: 1, borderColor: '#A7D4C2', backgroundColor: colors.successSoft, borderRadius: radius.sm },
  okBannerText: { flex: 1, color: colors.success, fontSize: 10, lineHeight: 15, fontWeight: '600' },

  row: { paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderWidth: 1, borderColor: '#EDEDED', borderRadius: radius.sm, backgroundColor: colors.surface },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowLabel: { flex: 1, color: colors.ink, fontSize: 11, fontWeight: '700' },
  rowTag: { fontSize: 8, fontWeight: '900', letterSpacing: 0.4 },
  rowValues: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: 6 },
  rowValueCol: { flex: 1 },
  rowValueCaption: { color: colors.subtle, fontSize: 8, fontWeight: '800', letterSpacing: 0.4 },
  rowDeclared: { color: colors.muted, fontSize: 11, fontWeight: '700', marginTop: 2 },
  rowActual: { fontSize: 11, fontWeight: '800', marginTop: 2 },
  rowExplain: { color: colors.muted, fontSize: 9, lineHeight: 13, marginTop: 6, fontStyle: 'italic' },

  footerLine: { marginTop: 2, paddingTop: spacing.sm, borderTopWidth: 1, borderTopColor: '#EDEDED' },
  footerText: { color: colors.subtle, fontSize: 9, fontWeight: '700', textAlign: 'center' },
});
