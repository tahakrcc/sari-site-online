import { describe, expect, test, vi } from 'vitest';

import { createAppConvexLogger, serverErrorNotice } from '../../lib/convexLogger';

describe('Convex client error presentation', () => {
  test('leaves auth failures to the form without suppressing other failures', () => {
    const notify = vi.fn();
    const logger = createAppConvexLogger(notify);
    logger.error('[CONVEX A(auth:signIn)] Server Error: InvalidSecret');
    expect(notify).not.toHaveBeenCalled();
    logger.error('[CONVEX Q(players:me)] Server Error');
    expect(notify).toHaveBeenCalledTimes(1);
  });
  test('converts an existing-account stack into a user-facing warning', () => {
    expect(
      serverErrorNotice(
        '[CONVEX A(auth:signIn)] [Request ID: abc] Server Error\nUncaught Error: Uncaught Error: Account taha already exists\n at handler',
      ),
    ).toEqual({
      title: 'İşlem tamamlanamadı',
      message: 'Bu kullanıcı adı zaten alınmış. Başka bir kullanıcı adı seç.',
    });
  });

  test('keeps safe Turkish business errors but hides technical exceptions', () => {
    expect(
      serverErrorNotice('[CONVEX M(players:changePassword)] Uncaught Error: Şifre en az 10 karakter olmalı.'),
    ).toEqual({ title: 'İşlem tamamlanamadı', message: 'Şifre en az 10 karakter olmalı.' });
    expect(
      serverErrorNotice('[CONVEX Q(players:me)] Uncaught Error: TypeError: Cannot read properties of undefined'),
    ).toEqual({ title: 'Veriler yüklenemedi', message: 'Sunucu işlemi tamamlayamadı. Lütfen tekrar dene.' });
  });

  test('deduplicates the same repeated server error during the cooldown', () => {
    const onServerError = vi.fn();
    let timestamp = 1_000;
    const logger = createAppConvexLogger(onServerError, () => timestamp);
    const error = '[CONVEX M(listings:create)] Uncaught Error: İlan oluşturulamadı.';

    logger.error(error);
    logger.error(error);
    expect(onServerError).toHaveBeenCalledTimes(1);

    timestamp += 4_001;
    logger.error(error);
    expect(onServerError).toHaveBeenCalledTimes(2);
  });
});
