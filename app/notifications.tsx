import { ScreenSafeArea } from '@/components/ui/ScreenSafeArea';
import { runtimeLocaleTag } from '@/lib/runtimeLocale';

import { useSafeRouter } from '@/lib/navigation';
import { useState } from 'react';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { LocalizedAlert as Alert } from '@/lib/localizedAlert';

import { AppIcon } from '@/components/ui/AppIcon'; import { MarketHeader } from '@/components/ui/MarketHeader'; import { ScreenState } from '@/components/ui/ScreenState'; import { colors, spacing } from '@/constants/theme'; import { useMyNotificationsState, useNotificationMutations, useUnreadNotificationCount } from '@/hooks/api';

export default function NotificationsScreen() {
  const router = useSafeRouter(); const notificationState = useMyNotificationsState(); const notifications = notificationState.items; const { markAllRead, markRead, removeNotification, removeAllNotifications } = useNotificationMutations();
  const [busy, setBusy] = useState(false);
  const unreadCount = useUnreadNotificationCount();
  // Bildirimler artık ekran açılınca otomatik okunmuş sayılmaz; kullanıcı kendi işaretler.
  const onRemove = (notificationId: string) => { void removeNotification({ notificationId: notificationId as never }).catch(() => undefined); };
  const onOpen = (item: { id: string; read: boolean; type: string; listingGameId?: string; vehicleGameId?: string; targetPath?: string }) => {
    if (!item.read) void markRead({ notificationId: item.id as never }).catch(() => undefined);
    openNotification(router, item);
  };
  const run = (action: () => Promise<void>) => { if (busy) return; setBusy(true); void action().catch(() => undefined).finally(() => setBusy(false)); };
  const confirmRemoveAll = () => {
    if (busy || notifications.length === 0) return;
    Alert.alert('Tümünü sil', 'Tüm bildirimlerin kalıcı olarak silinecek. Onaylıyor musun?', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Sil', style: 'destructive', onPress: () => run(removeAllNotifications) },
    ]);
  };
  return <ScreenSafeArea style={styles.screen}><MarketHeader title="Bildirimler" compact onBack={() => router.back()} />
    <View style={styles.actions}>
      <Pressable accessibilityLabel="Tüm bildirimleri okundu işaretle" disabled={busy || unreadCount === 0} onPress={() => run(markAllRead)} style={[styles.action, (busy || unreadCount === 0) && styles.actionDisabled]}><AppIcon name="verified" size={14} color={unreadCount === 0 ? colors.subtle : colors.brandBlue} /><Text style={[styles.actionText, unreadCount === 0 && styles.actionTextDisabled]}>Tümünü Oku{unreadCount > 0 ? ` (${unreadCount})` : ''}</Text></Pressable>
      <Pressable accessibilityLabel="Tüm bildirimleri sil" disabled={busy || notifications.length === 0} onPress={confirmRemoveAll} style={[styles.action, (busy || notifications.length === 0) && styles.actionDisabled]}><AppIcon name="close" size={14} color={notifications.length === 0 ? colors.subtle : colors.danger} /><Text style={[styles.actionText, { color: notifications.length === 0 ? colors.subtle : colors.danger }]}>Tümünü Sil</Text></Pressable>
    </View><FlatList data={notifications} keyExtractor={(item) => item.id} contentContainerStyle={styles.content} initialNumToRender={12} maxToRenderPerBatch={10} windowSize={7} onEndReachedThreshold={0.4} onEndReached={() => { if (notificationState.canLoadMore && !notificationState.isLoadingMore) notificationState.loadMore(); }} renderItem={({ item }) => <View style={[styles.card, !item.read && styles.unread]}><Pressable accessibilityLabel={`${item.title} bildirimini aç`} onPress={() => onOpen(item)} style={({ pressed }) => [styles.cardMain, pressed && styles.pressed]}><View style={styles.icon}><AppIcon name={notificationIcon(item.type)} size={20} color={notificationColor(item.type)} /></View><View style={styles.copy}><Text style={styles.title}>{item.title}</Text><Text style={styles.message}>{item.message}</Text><Text style={styles.time}>{formatNotificationDate(item.createdAt)}</Text></View></Pressable><Pressable accessibilityLabel="Bildirimi sil" hitSlop={10} onPress={() => onRemove(item.id)} style={styles.removeButton}><AppIcon name="close" size={14} color={colors.subtle} /></Pressable></View>} ListFooterComponent={notificationState.isLoadingMore ? <ScreenState kind="loading" compact title="Daha fazla bildirim yükleniyor" /> : null} ListEmptyComponent={notificationState.isLoading ? <ScreenState kind="loading" compact title="Bildirimler yükleniyor" description="Güncel hareketler hazırlanıyor." /> : <ScreenState kind="empty" compact icon="bell" title="Yeni bildirim yok" description="Fiyat alarmları, takip edilen satıcılar ve favori ilan hareketleri burada görünür." />} /></ScreenSafeArea>;
}
// Sunucunun ürettiği tüm bildirim tipleri için ikon/renk eşlemesi. Eşlenmemiş tipler
// nötr bir ikona düşer (uyarı ikonuna değil — ödül/teklif bildirimleri hata gibi görünmesin).
type NotificationKind =
  | 'reward' | 'trade' | 'offer' | 'message' | 'gallery' | 'alert' | 'danger' | 'info';

const NOTIFICATION_KINDS: Record<string, NotificationKind> = {
  achievement: 'reward', level_up: 'reward', daily_reward: 'reward',
  weekly_mission: 'reward', gallery_contest_reward: 'reward', weekly_leaderboard_reward: 'reward',
  sold: 'trade',
  commission: 'trade', market_fee: 'trade', listing_fee: 'trade',
  offer: 'offer', counter: 'offer', accepted: 'offer', rejected: 'danger',
  offer_funds_required: 'danger', offer_buyer_ready: 'offer', offer_expired: 'info', offer_cancelled: 'info',
  message: 'message',
  gallery_deal: 'gallery', gallery_update: 'gallery', listing_edit_approval: 'gallery',
  listing_edit_rejected: 'danger',
  price_drop: 'alert', favorite_reminder: 'alert', favorite_sold: 'alert', listing: 'info', player: 'info', system: 'info',
  auction_announcement: 'alert', auction_reminder: 'alert', auction_outbid: 'offer', auction_won: 'trade', auction_refund: 'info', auction_cancelled: 'info',
  report_resolved: 'alert', security: 'danger',
};

const KIND_ICONS: Record<NotificationKind, string> = {
  reward: 'rare', trade: 'verified', offer: 'document', message: 'message',
  gallery: 'car', alert: 'bell', danger: 'warning', info: 'document',
};

const kindOf = (type: string): NotificationKind => NOTIFICATION_KINDS[type] ?? 'info';
const notificationIcon = (type: string) => KIND_ICONS[kindOf(type)] as never;
const notificationColor = (type: string) => {
  const kind = kindOf(type);
  if (kind === 'danger') return colors.danger;
  if (kind === 'reward') return colors.primaryDark;
  if (kind === 'trade') return colors.success;
  return colors.brandBlue;
};

// Bildirime dokununca ilgili ekrana götürür (ödüllerin ilanı yoktur → Ödül Merkezi).
function openNotification(
  router: ReturnType<typeof useSafeRouter>,
  item: { type: string; listingGameId?: string; vehicleGameId?: string; targetPath?: string },
) {
  if (item.targetPath?.startsWith('/')) return router.push(item.targetPath as never);
  const kind = kindOf(item.type);
  // Güvenlik bildirimi (şifre kurtarma vb.) → Mesajlar'ın Destek sekmesine götürür.
  if (item.type === 'security') return router.push({ pathname: '/messages', params: { tab: 'support' } });
  if (item.type === 'report_resolved') return router.push('/my-reports');
  if (item.type === 'weekly_leaderboard_reward') return router.push('/leaderboard');
  if (kind === 'reward') {
    if (item.type === 'weekly_mission') return router.push('/missions');
    // Seviye atlama ve başarım bildirimleri Ödül Merkezi'ne değil Seviye/XP ekranına gider.
    if (item.type === 'level_up' || item.type === 'achievement') return router.push('/profile/level');
    return router.push('/rewards');
  }
  if (kind === 'message') return router.push('/messages');
  if (item.listingGameId) return router.push(`/listing/${item.listingGameId}`);
  if (item.vehicleGameId) return router.push(`/vehicle/${item.vehicleGameId}`);
}

const formatNotificationDate = (value: string | number) => new Intl.DateTimeFormat(runtimeLocaleTag(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
const styles = StyleSheet.create({ screen: { flex: 1, backgroundColor: colors.background }, content: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xxxl }, card: { minHeight: 72, flexDirection: 'row', alignItems: 'stretch', borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, cardMain: { flex: 1, flexDirection: 'row', alignItems: 'center', padding: spacing.md }, unread: { borderLeftWidth: 3, borderLeftColor: colors.primary }, pressed: { opacity: 0.65 }, icon: { width: 44, height: 44, borderWidth: 1, borderColor: '#CADCE5', backgroundColor: '#F4F8FA', alignItems: 'center', justifyContent: 'center' }, copy: { flex: 1, marginLeft: spacing.md, marginRight: spacing.sm }, title: { color: colors.ink, fontSize: 14, fontWeight: '700' }, message: { color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 4 }, time: { color: colors.subtle, fontSize: 11, marginTop: 5 }, removeButton: { width: 44, alignItems: 'center', justifyContent: 'center', borderLeftWidth: 1, borderLeftColor: colors.border }, actions: { flexDirection: 'row', gap: spacing.sm, paddingHorizontal: spacing.lg, paddingTop: spacing.md }, action: { flex: 1, minHeight: 38, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }, actionDisabled: { opacity: 0.5 }, actionText: { flexShrink: 1, textAlign: 'center', color: colors.brandBlue, fontSize: 10, fontWeight: '900' }, actionTextDisabled: { color: colors.subtle } });
