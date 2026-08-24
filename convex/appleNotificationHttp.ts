import { httpAction } from './_generated/server';
import { internal } from './_generated/api';

function response(status: number) { return new Response(status === 200 ? 'ok' : 'invalid request', { status, headers: { 'content-type': 'text/plain; charset=utf-8' } }); }

export const appStoreV2 = httpAction(async (ctx, request) => {
  if (Number(request.headers.get('content-length') ?? '0') > 65_536) return response(413);
  let signedPayload: string | undefined;
  try {
    const body = await request.json() as { signedPayload?: unknown };
    if (typeof body.signedPayload === 'string') signedPayload = body.signedPayload;
  } catch { return response(400); }
  if (!signedPayload || signedPayload.length > 65_536) return response(400);
  const result: { accepted: boolean } = await ctx.runAction(internal.appleNotifications.verifyNotification, { signedPayload });
  return response(result.accepted ? 200 : 403);
});
