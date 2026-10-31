import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { useSafeRouter } from '@/lib/navigation';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';

import { AppIcon } from '@/components/ui/AppIcon';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { MarketHeader } from '@/components/ui/MarketHeader';
import { ScreenState } from '@/components/ui/ScreenState';
import { colors, radius, spacing } from '@/constants/theme';
import { formatDateTime } from '@/lib/dateTime';
import { useMyModerationReports } from '@/hooks/api';

const KIND_LABEL: Record<string, string> = { listing: 'İlan', gallery: 'Galeri', profile: 'Profil' };
const ACTION_LABEL: Record<string, string> = {
  removed: 'İçerik kaldırıldı',
  warning: 'Uyarı verildi',
  no_action: 'İşlem yapılmadı',
};

export default function MyReportsScreen() {
  const router = useSafeRouter();
  const { items, isLoading, canLoadMore, loadMore } = useMyModerationReports();

  return (
    <ScreenSafeArea style={styles.screen}>
      <MarketHeader title="Şikâyetlerim" compact onBack={() => router.back()} />
      {isLoading ? (
        <ScreenState kind="loading" title="Şikâyetler yükleniyor" />
      ) : (
        <FlatList
          data={items}
          onEndReached={() => { if (canLoadMore) loadMore(); }}
          onEndReachedThreshold={0.5}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.content}
          renderItem={({ item }) => {
            const resolved = item.status === 'reviewed';
            const action = item.resolutionAction ?? 'no_action';
            return (
              <Pressable
                accessibilityLabel={`${item.title} şikâyetini aç`}
                onPress={() => router.push(item.route as any)}
                style={({ pressed }) => [styles.card, pressed && styles.pressed]}
              >
                <View style={styles.cardHead}>
                  <Text style={styles.kind}>{KIND_LABEL[item.kind] ?? 'Şikâyet'}</Text>
                  <View
                    style={[
                      styles.statusPill,
                      resolved ? styles.statusResolved : styles.statusOpen,
                    ]}
                  >
                    <Text
                      style={[
                        styles.statusText,
                        resolved ? styles.statusTextResolved : styles.statusTextOpen,
                      ]}
                    >
                      {resolved ? 'SONUÇLANDI' : 'İNCELENİYOR'}
                    </Text>
                  </View>
                </View>
                <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.reason}>Neden: {item.reason}</Text>
                {item.note ? <Text style={styles.note}>Notun: {item.note}</Text> : null}

                {resolved ? (
                  <View style={styles.resolution}>
                    <View style={styles.resolutionHead}>
                      <AppIcon
                        name={action === 'no_action' ? 'info' : 'verified'}
                        size={15}
                        color={action === 'no_action' ? colors.muted : colors.success}
                      />
                      <Text style={styles.resolutionAction}>{ACTION_LABEL[action]}</Text>
                    </View>
                    <Text style={styles.resolutionNote}>
                      {item.resolutionNote ??
                        (action === 'no_action'
                          ? 'İnceleme sonucunda kurallara aykırı bir durum bulunmadı.'
                          : 'Şikâyetin doğrultusunda gerekli işlem yapıldı.')}
                    </Text>
                    <Text style={styles.resolutionMeta}>
                      {item.resolvedByName ? `${item.resolvedByName} · ` : ''}
                      {item.resolvedAt ? formatDateTime(item.resolvedAt) : ''}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.pendingText}>
                    Şikâyetin moderasyon ekibinde. Sonuçlanınca bildirim alacaksın.
                  </Text>
                )}
              </Pressable>
            );
          }}
          ListEmptyComponent={
            <ScreenState kind="empty" compact icon="shield" title="Henüz şikâyet göndermedin" />
          }
        />
      )}
    </ScreenSafeArea>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl },
  card: {
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
  },
  pressed: { opacity: 0.8 },
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  kind: { color: colors.brandBlue, fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  statusPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm },
  statusOpen: { backgroundColor: '#FFF9E2' },
  statusResolved: { backgroundColor: colors.successSoft },
  statusText: { fontSize: 8, fontWeight: '900', letterSpacing: 0.5 },
  statusTextOpen: { color: colors.primaryDark },
  statusTextResolved: { color: colors.success },
  title: { color: colors.ink, fontSize: 13, fontWeight: '800', marginTop: 6 },
  reason: { color: colors.muted, fontSize: 10, marginTop: 4 },
  note: { color: colors.subtle, fontSize: 9, marginTop: 3, fontStyle: 'italic' },
  pendingText: { color: colors.muted, fontSize: 9, marginTop: spacing.sm, lineHeight: 14 },
  resolution: {
    marginTop: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: '#F4F8FA',
    borderWidth: 1,
    borderColor: '#CADCE5',
  },
  resolutionHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  resolutionAction: { color: colors.ink, fontSize: 11, fontWeight: '800' },
  resolutionNote: { color: colors.muted, fontSize: 10, marginTop: 5, lineHeight: 15 },
  resolutionMeta: { color: colors.subtle, fontSize: 8, marginTop: 6 },
});
