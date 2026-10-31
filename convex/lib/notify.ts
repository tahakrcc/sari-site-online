import { MutationCtx } from '../_generated/server';
import { Id } from '../_generated/dataModel';
import { internal } from '../_generated/api';
import { insertNotification } from './commonCounters';

type NotifyArgs = {
  playerId: Id<'players'>;
  type: string;
  title: string;
  message: string;
  listingGameId?: string;
  vehicleGameId?: string;
  // false ise yalnızca uygulama içi bildirim oluşturulur, push gönderilmez.
  push?: boolean;
  // false ise uygulama içi kayıt oluşturulmaz; yalnızca push gönderilebilir.
  inApp?: boolean;
  data?: Record<string, string | number | boolean | null>;
  now?: number;
};

// Uygulama içi bildirimi oluşturur ve (push !== false ise) oyuncunun kayıtlı
// cihazlarına Expo push bildirimini zamanlar. Push gönderimi ana mutation'ı
// bloklamaz (scheduler ile ayrı çalışır) ve hatası işlemi geri almaz.
export async function notify(ctx: MutationCtx, args: NotifyArgs) {
  const now = args.now ?? Date.now();
  const notificationId = args.inApp === false ? null : await insertNotification(ctx, {
    playerId: args.playerId,
    listingGameId: args.listingGameId,
    vehicleGameId: args.vehicleGameId,
    targetPath: typeof args.data?.url === 'string' ? args.data.url.slice(0, 200) : undefined,
    type: args.type,
    title: args.title,
    message: args.message,
    read: false,
    createdAt: now,
  });
  if (args.push === false) return;
  const registrations = await ctx.db.query('pushTokenRegistrations').withIndex('by_player', (q) => q.eq('playerId', args.playerId)).take(100);
  const tokens = registrations.map((registration) => registration.token);
  if (tokens.length === 0) return;
  const data: Record<string, string | number | boolean | null> = { type: args.type, ...(args.data ?? {}), notificationId };
  if (args.listingGameId) data.listingGameId = args.listingGameId;
  if (args.vehicleGameId) data.vehicleGameId = args.vehicleGameId;
  await ctx.scheduler.runAfter(0, internal.push.deliver, {
    recipients: tokens.slice(0, 100).map((token) => ({ playerId: args.playerId, token })),
    title: args.title,
    body: args.message,
    data,
  });
}
