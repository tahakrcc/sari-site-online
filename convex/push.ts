import { internalMutation } from './functions';
import { v } from 'convex/values';
import { makeFunctionReference } from 'convex/server';
import { env, internalAction } from './_generated/server';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';

const scalar = v.union(v.string(), v.number(), v.boolean(), v.null());
const dataValidator = v.record(v.string(), scalar);
const recipientValidator = v.object({ playerId: v.id('players'), token: v.string() });
const ticketResultValidator = v.object({ playerId: v.id('players'), token: v.string(), ticketId: v.optional(v.string()), ok: v.boolean(), errorCode: v.optional(v.string()), errorMessage: v.optional(v.string()) });
const checkReceiptsRef = makeFunctionReference<'action', { ticketIds: string[] }, { checked: number; retrying: number }>('push:checkReceipts');

function validToken(value: string) { return value.length <= 200 && /^(ExponentPushToken|ExpoPushToken)\[[A-Za-z0-9_-]{8,180}\]$/.test(value); }
function safeProviderMessage(value: unknown) {
  if (typeof value !== 'string') return undefined;
  return value.replace(/(?:ExponentPushToken|ExpoPushToken)\[[^\]]+\]/g, '[PUSH_TOKEN]').replace(/[\u0000-\u001F]/g, ' ').trim().slice(0, 300) || undefined;
}
async function expoFetch(url: string, body: unknown): Promise<Response> {
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const accessToken = (env as typeof env & { EXPO_ACCESS_TOKEN?: string }).EXPO_ACCESS_TOKEN;
      const response = await fetch(url, { method: 'POST', signal: controller.signal, headers: { Accept: 'application/json', 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, body: JSON.stringify(body) });
      if ((response.status < 500 && response.status !== 429) || attempt === 3) return response;
    } catch { if (attempt === 3) throw new Error('push_provider_unavailable'); }
    finally { clearTimeout(timer); }
    await new Promise((resolve) => setTimeout(resolve, attempt * 150));
  }
  throw new Error('push_provider_unavailable');
}

export const persistTickets = internalMutation({
  args: { results: v.array(ticketResultValidator) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const now = Date.now();
    const receiptIds: string[] = [];
    for (const result of args.results.slice(0, 100)) {
      if (result.errorCode === 'DeviceNotRegistered') {
        const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', result.token)).unique();
        if (registration?.playerId === result.playerId) await ctx.db.delete(registration._id);
        const player = await ctx.db.get(result.playerId);
        if (player) await ctx.db.patch(player._id, { pushTokens: (player.pushTokens ?? []).filter((token) => token !== result.token) });
      }
      await ctx.db.insert('pushDeliveries', { ticketId: result.ticketId, playerId: result.playerId, token: result.token, status: result.ok ? 'ticket_ok' : 'ticket_error', errorCode: result.errorCode, errorMessage: result.errorMessage, receiptAttempts: 0, createdAt: now, updatedAt: now });
      if (result.ok && result.ticketId) receiptIds.push(result.ticketId);
    }
    return receiptIds;
  },
});

export const deliver = internalAction({
  args: { recipients: v.array(recipientValidator), title: v.string(), body: v.string(), data: v.optional(dataValidator) },
  returns: v.object({ accepted: v.number(), rejected: v.number() }),
  handler: async (ctx, args) => {
    if (args.recipients.length > 100 || args.title.length > 120 || args.body.length > 500) throw new Error('Geçersiz push paketi.');
    const recipients: {playerId:Id<'players'>;token:string}[] = await ctx.runQuery(makeFunctionReference<'query', {recipients:{playerId:Id<'players'>;token:string}[];type:string}, {playerId:Id<'players'>;token:string}[]>('notificationPreferences:filterPush'), {recipients:args.recipients.filter((recipient) => validToken(recipient.token)),type:typeof args.data?.type==='string'?args.data.type:'other'});
    if (!recipients.length) return { accepted: 0, rejected: args.recipients.length };
    let response: Response;
    try { response = await expoFetch('https://exp.host/--/api/v2/push/send', recipients.map(({ token }) => ({ to: token, title: args.title, body: args.body, sound: 'default', data: args.data ?? {} }))); }
    catch {
      await ctx.runMutation(internal.push.persistTickets, { results: recipients.map((recipient) => ({ ...recipient, ok: false, errorCode: 'provider_unavailable' })) });
      return { accepted: 0, rejected: recipients.length };
    }
    let payload: unknown; try { payload = await response.json(); } catch { payload = null; }
    const tickets = typeof payload === 'object' && payload !== null && Array.isArray((payload as { data?: unknown }).data) ? (payload as { data: unknown[] }).data : [];
    const results = recipients.map((recipient, index) => {
      const ticket = typeof tickets[index] === 'object' && tickets[index] !== null ? tickets[index] as { status?: unknown; id?: unknown; message?: unknown; details?: { error?: unknown } } : {};
      const ok = response.ok && ticket.status === 'ok' && typeof ticket.id === 'string';
      return { ...recipient, ok, ticketId: ok ? ticket.id as string : undefined, errorCode: typeof ticket.details?.error === 'string' ? ticket.details.error.slice(0, 80) : response.ok ? 'invalid_ticket' : `http_${response.status}`, errorMessage: safeProviderMessage(ticket.message) };
    });
    const receiptIds = await ctx.runMutation(internal.push.persistTickets, { results });
    if (receiptIds.length) await ctx.scheduler.runAfter(15 * 60 * 1000, checkReceiptsRef, { ticketIds: receiptIds });
    return { accepted: results.filter((item) => item.ok).length, rejected: args.recipients.length - results.filter((item) => item.ok).length };
  },
});

export const applyReceipts = internalMutation({
  args: { receipts: v.array(v.object({ ticketId: v.string(), ok: v.boolean(), errorCode: v.optional(v.string()), errorMessage: v.optional(v.string()), transient: v.boolean() })) },
  returns: v.array(v.string()),
  handler: async (ctx, args) => {
    const retry: string[] = [];
    for (const receipt of args.receipts.slice(0, 100)) {
      const delivery = await ctx.db.query('pushDeliveries').withIndex('by_ticket', (q) => q.eq('ticketId', receipt.ticketId)).unique();
      if (!delivery || delivery.status === 'receipt_ok') continue;
      const attempts = delivery.receiptAttempts + 1;
      if (receipt.errorCode === 'DeviceNotRegistered') {
        const registration = await ctx.db.query('pushTokenRegistrations').withIndex('by_token', (q) => q.eq('token', delivery.token)).unique();
        if (registration?.playerId === delivery.playerId) await ctx.db.delete(registration._id);
        const player = await ctx.db.get(delivery.playerId);
        if (player) await ctx.db.patch(player._id, { pushTokens: (player.pushTokens ?? []).filter((token) => token !== delivery.token) });
      }
      const shouldRetry = receipt.transient && attempts < 3;
      await ctx.db.patch(delivery._id, { status: receipt.ok ? 'receipt_ok' : shouldRetry ? 'retry_pending' : 'receipt_error', errorCode: receipt.errorCode, errorMessage: receipt.errorMessage, receiptAttempts: attempts, updatedAt: Date.now() });
      if (shouldRetry) retry.push(receipt.ticketId);
    }
    return retry;
  },
});

export const checkReceipts = internalAction({
  args: { ticketIds: v.array(v.string()) },
  returns: v.object({ checked: v.number(), retrying: v.number() }),
  handler: async (ctx, args) => {
    const ids = [...new Set(args.ticketIds)].filter((id) => id.length <= 200).slice(0, 100);
    if (!ids.length) return { checked: 0, retrying: 0 };
    let response: Response;
    try { response = await expoFetch('https://exp.host/--/api/v2/push/getReceipts', { ids }); }
    catch {
      const retry: string[] = await ctx.runMutation(internal.push.applyReceipts, { receipts: ids.map((ticketId) => ({ ticketId, ok: false, errorCode: 'provider_unavailable', transient: true })) });
      if (retry.length) await ctx.scheduler.runAfter(5 * 60 * 1000, checkReceiptsRef, { ticketIds: retry });
      return { checked: 0, retrying: retry.length };
    }
    let payload: unknown; try { payload = await response.json(); } catch { payload = null; }
    const data = typeof payload === 'object' && payload !== null && typeof (payload as { data?: unknown }).data === 'object' && (payload as { data?: unknown }).data !== null ? (payload as { data: Record<string, unknown> }).data : {};
    const receipts = ids.map((ticketId) => {
      const item = typeof data[ticketId] === 'object' && data[ticketId] !== null ? data[ticketId] as { status?: unknown; message?: unknown; details?: { error?: unknown } } : {};
      const errorCode = typeof item.details?.error === 'string' ? item.details.error.slice(0, 80) : item.status === 'ok' ? undefined : 'receipt_unavailable';
      return { ticketId, ok: item.status === 'ok', errorCode, errorMessage: safeProviderMessage(item.message), transient: !response.ok || !item.status || errorCode === 'MessageRateExceeded' };
    });
    const retry: string[] = await ctx.runMutation(internal.push.applyReceipts, { receipts });
    if (retry.length) await ctx.scheduler.runAfter(5 * 60 * 1000, checkReceiptsRef, { ticketIds: retry });
    return { checked: receipts.length, retrying: retry.length };
  },
});
