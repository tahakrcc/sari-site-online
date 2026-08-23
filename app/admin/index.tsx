import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

import { AppIcon } from '@/components/ui/AppIcon';
import { AdminSection, AdminShell, AdminStat } from '@/components/admin/AdminShell';
import { colors, spacing } from '@/constants/theme';
import { formatPrice } from '@/data/mock';
import { useAdminOverview, useAdminSystemStats } from '@/hooks/api';

// Yönetim merkezi: oyunun canlı göstergeleri + tüm admin araçlarına giriş.
export default function AdminHomeScreen() {
  const router = useRouter();
  const overview = useAdminOverview();
  const systemStats = useAdminSystemStats();

  if (overview === undefined || systemStats === undefined) return <AdminShell title="Yönetim Merkezi" loading />;
  if (overview === null || systemStats === null) return <AdminShell title="Yönetim Merkezi" denied />;

  const tools: { title: string; description: string; route: string; icon: string }[] = [
    { title: 'Oyuncular', description: 'Tüm hesapları gör, ara, bakiye/XP/seviye ver', route: '/admin/players', icon: 'shield' },
    { title: 'İşlem Geçmişi', description: 'Alıcı, satıcı, ilan ve araç bazında satış defteri', route: '/admin/transactions', icon: 'document' },
    { title: 'İlan Yönetimi', description: 'Aktif ilanları filtrele, sistem olarak satın al veya yayından kaldır', route: '/admin/listings', icon: 'cart' },
    { title: 'Duyuru & Özellik Oylaması', description: 'Ana sayfada görünen duyuru yayınla, yol haritasını oylat', route: '/admin/announcements', icon: 'rare' },
    { title: 'Toplu Etkinlik Hediyesi', description: 'Herkese bildirim gönder, nakit veya XP dağıt', route: '/admin/broadcast', icon: 'bell' },
    { title: 'Denetim Günlüğü', description: 'Yapılan tüm yönetici müdahalelerinin kaydı', route: '/admin/audit', icon: 'document' },
    { title: 'Tekil Araç Üret', description: '3D önizlemeli, nadir/koleksiyon aracı oluştur', route: '/admin/vehicles/new', icon: 'car' },
    { title: 'Rastgele İlan Üret', description: 'Sistem pazarına toplu satılık araç ekle', route: '/admin/generate', icon: 'add' },
    { title: 'Moderasyon', description: 'Açık şikâyetleri incele ve ilan kaldır', route: '/admin/moderation', icon: 'warning' },
    { title: 'Model Fotoğrafları (3D)', description: 'Tüm modellerin 3D\'sinden 4 açı ilan fotoğrafı çek', route: '/admin/model-photos', icon: 'car' },
  ];

  return (
    <AdminShell title="Yönetim Merkezi">
      <AdminSection
        title="Ekonomi"
        hint={`Para arzı, oyuncuların elindeki toplam bakiyedir. En fazla ${overview.scanLimit} kayıt taranır.`}
      >
        <View style={styles.statRow}>
          <AdminStat label="TOPLAM PARA ARZI" value={formatPrice(overview.economy.moneySupply)} accent />
          <AdminStat label="ORTALAMA BAKİYE" value={formatPrice(overview.economy.averageBalance)} />
        </View>
        {overview.economy.richest.length > 0 ? (
          <View style={styles.richList}>
            <Text style={styles.richTitle}>EN YÜKSEK BAKİYELER</Text>
            {overview.economy.richest.map((entry, index) => (
              <Pressable
                key={entry.id}
                accessibilityLabel={`${entry.name} oyuncusunu aç`}
                onPress={() => router.push(`/admin/player/${entry.id}`)}
                style={styles.richRow}
              >
                <Text style={styles.richRank}>{index + 1}</Text>
                <Text style={styles.richName} numberOfLines={1}>{entry.name}</Text>
                <Text style={styles.richBalance}>{formatPrice(entry.balance)}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </AdminSection>

      <AdminSection
        title="Sistem İstatistikleri (Makro)"
        hint="Sistem tarafından oyunculara ödenen ve oyunculardan kesilen tutarlar."
      >
        <View style={styles.statRow}>
          <AdminStat label="HURDA ARAÇ (GİDER)" value={formatPrice(systemStats.totalScrapExpenses)} accent />
          <AdminStat label="HURDA ARAÇ (GELİR)" value={formatPrice(systemStats.totalScrapIncome)} accent />
          <AdminStat label="İLAN ÜCRETLERİ" value={formatPrice(systemStats.totalListingFees)} />
        </View>
      </AdminSection>

      <AdminSection title="Oyuncular">
        <View style={styles.statRow}>
          <AdminStat label="TOPLAM OYUNCU" value={`${overview.players.total}`} accent />
          <AdminStat label="GALERİ SAHİBİ" value={`${overview.players.galleries}`} />
          <AdminStat label="ADMIN" value={`${overview.players.admins}`} />
          <AdminStat label="SON 24 SAAT YENİ" value={`${overview.players.newToday}`} />
        </View>
      </AdminSection>

      <AdminSection title="Piyasa ve hareket">
        <View style={styles.statRow}>
          <AdminStat label="AKTİF İLAN" value={`${overview.market.activeListings}`} accent />
          <AdminStat label="SİSTEM İLANI" value={`${overview.market.systemListings}`} />
          <AdminStat label="TOPLAM ARAÇ" value={`${overview.market.vehicles}`} />
          <AdminStat label="OYUNCUDA ARAÇ" value={`${overview.market.playerOwnedVehicles}`} />
        </View>
        <View style={styles.statRow}>
          <AdminStat label="24 SAAT İŞLEM" value={`${overview.activity.transactions24h}`} />
          <AdminStat label="24 SAAT HACİM" value={formatPrice(overview.activity.volume24h)} accent />
          <AdminStat label="TOPLAM İŞLEM" value={`${overview.activity.transactionsTotal}`} />
          <AdminStat label="AÇIK ŞİKÂYET" value={`${overview.activity.openReports}`} />
        </View>
      </AdminSection>

      <AdminSection title="Araçlar" hint="Yönetim işlemlerinin tamamı denetim günlüğüne kaydedilir.">
        {tools.map((tool) => (
          <Pressable
            key={tool.route}
            accessibilityLabel={`${tool.title} ekranını aç`}
            onPress={() => router.push(tool.route as never)}
            style={({ pressed }) => [styles.tool, pressed && styles.toolPressed]}
          >
            <View style={styles.toolIcon}>
              <AppIcon name={tool.icon as never} size={18} color={colors.brandBlue} />
            </View>
            <View style={styles.toolCopy}>
              <Text style={styles.toolTitle}>{tool.title}</Text>
              <Text style={styles.toolText}>{tool.description}</Text>
            </View>
            <AppIcon name="right" size={15} color={colors.subtle} />
          </Pressable>
        ))}
      </AdminSection>
    </AdminShell>
  );
}

const styles = StyleSheet.create({
  statRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  richList: { marginTop: spacing.md, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: spacing.sm },
  richTitle: { color: colors.subtle, fontSize: 7, fontWeight: '900', letterSpacing: 0.6, marginBottom: 6 },
  richRow: { minHeight: 34, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  richRank: { width: 18, color: colors.subtle, fontSize: 9, fontWeight: '900' },
  richName: { flex: 1, color: colors.ink, fontSize: 10, fontWeight: '700' },
  richBalance: { color: colors.brandBlue, fontSize: 10, fontWeight: '900' },
  tool: { minHeight: 58, flexDirection: 'row', alignItems: 'center', padding: spacing.md, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FAFCFD' },
  toolPressed: { opacity: 0.7 },
  toolIcon: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F1F7FA' },
  toolCopy: { flex: 1, marginLeft: spacing.md },
  toolTitle: { color: colors.ink, fontSize: 11, fontWeight: '900' },
  toolText: { color: colors.muted, fontSize: 8, marginTop: 3 },
});
