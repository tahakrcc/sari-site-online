'use node';

import { Environment } from '@apple/app-store-server-library';
import { v } from 'convex/values';
import { internalAction } from './_generated/server';
import { internal } from './_generated/api';
import { createAppleVerifier } from './storeVerification';

export const verifyNotification = internalAction({
  args: { signedPayload: v.string() },
  returns: v.object({ accepted: v.boolean() }),
  handler: async (ctx, args) => {
    if (!args.signedPayload || args.signedPayload.length > 65_536) return { accepted: false };
    for (const environment of [Environment.PRODUCTION, Environment.SANDBOX]) {
      try {
        const verifier = createAppleVerifier(environment);
        const notification = await verifier.verifyAndDecodeNotification(args.signedPayload);
        const signedTransaction = notification.data?.signedTransactionInfo;
        if (!notification.notificationUUID || !notification.notificationType || (signedTransaction?.length ?? 0) > 32_768) return { accepted: false };
        const transaction = signedTransaction ? await verifier.verifyAndDecodeTransaction(signedTransaction) : undefined;
        if (transaction && (!transaction.transactionId || transaction.environment !== environment)) return { accepted: false };
        if (notification.notificationType === 'REFUND' || notification.notificationType === 'REVOKE') {
          if (!transaction?.transactionId) return { accepted: false };
          await ctx.runMutation(internal.store.processServerRefund, { provider: 'apple', eventId: notification.notificationUUID, eventType: notification.notificationType, externalTransactionId: `apple:${transaction.transactionId}` });
        } else {
          await ctx.runMutation(internal.store.recordServerEvent, { provider: 'apple', eventId: notification.notificationUUID, eventType: notification.notificationType, externalTransactionId: transaction?.transactionId ? `apple:${transaction.transactionId}` : undefined });
        }
        return { accepted: true };
      } catch { /* Try the signed payload against the other Apple environment. */ }
    }
    return { accepted: false };
  },
});
