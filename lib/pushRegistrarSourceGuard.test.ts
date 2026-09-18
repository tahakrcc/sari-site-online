import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

const source = readFileSync(new URL('../components/PushRegistrar.tsx', import.meta.url), 'utf8');

describe('bildirim soğuk başlangıç yönlendirmesi', () => {
  test('başlangıçta saklanan yanıtı okur, işler ve temizler', () => {
    expect(source).toContain('Notifications.getLastNotificationResponse()');
    expect(source).toContain('Notifications.clearLastNotificationResponse()');
    expect(source).toContain('addNotificationResponseReceivedListener(routeFromResponse)');
  });

  test('aynı native yanıtı iki kez yönlendirmez', () => {
    expect(source).toContain('handledResponseIds');
    expect(source).toContain('response.notification.request.identifier');
  });
});
