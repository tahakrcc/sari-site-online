import { afterEach, expect, test, vi } from 'vitest';
import { createOperationalReporter, reportAppError } from './operationalReporter';

const event = { context: 'test', message: 'unexpected failure' };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve(); };
afterEach(() => vi.unstubAllGlobals());

test('offline and anonymous errors are not queued or delivered', async () => {
  let enabled = false;
  const deliver = vi.fn(async () => {});
  const send = createOperationalReporter(deliver, () => enabled);
  send(event);
  enabled = true;
  await flush();
  expect(deliver).not.toHaveBeenCalled();
  send(event);
  expect(deliver).toHaveBeenCalledOnce();
});

test('deduplicates attempts, bounds distinct errors and reopens after five minutes', async () => {
  let now = 0;
  const deliver = vi.fn(async () => {});
  const send = createOperationalReporter(deliver, () => true, () => now);
  for (let index = 0; index < 20; index++) { send(event); await flush(); }
  expect(deliver).toHaveBeenCalledTimes(1);
  for (let index = 0; index < 20; index++) { send({ ...event, context: `error-${index}` }); await flush(); }
  expect(deliver).toHaveBeenCalledTimes(5);
  now = 300_000;
  send(event);
  expect(deliver).toHaveBeenCalledTimes(6);
});

test('permits one in-flight request, catches rejected delivery without retry', async () => {
  let reject!: (error: Error) => void;
  const deliver = vi.fn(() => new Promise<void>((_, fail) => { reject = fail; }));
  const send = createOperationalReporter(deliver, () => true);
  send(event);
  send({ ...event, context: 'second' });
  expect(deliver).toHaveBeenCalledOnce();
  reject(new Error('network failure'));
  await flush();
  send(event);
  expect(deliver).toHaveBeenCalledOnce();
});

test('a synchronous delivery failure releases the in-flight lock without throwing', () => {
  const deliver = vi.fn(() => { throw new Error('client unavailable'); });
  const send = createOperationalReporter(deliver, () => true);
  expect(() => send(event)).not.toThrow();
  send(event);
  send({ ...event, context: 'different-error' });
  expect(deliver).toHaveBeenCalledTimes(2);
});

test('redacts before sending, bounds payload and preserves native fatal severity', () => {
  const deliver = vi.fn(async () => {});
  const send = createOperationalReporter(deliver, () => true);
  send({ context: 'x'.repeat(500), message: 'password="secret-value" Bearer abc.def user@example.com https://example.com/a?token=private', stack: 's'.repeat(20_000), source: 'unhandled', severity: 'fatal' });
  const sent = deliver.mock.calls[0] as unknown as [typeof event & { stack: string; severity: string }];
  expect(JSON.stringify(sent)).not.toMatch(/secret-value|abc\.def|user@example|token=private/);
  expect(sent[0].context).toHaveLength(120);
  expect(sent[0].stack).toHaveLength(2_000);
  expect(sent[0].severity).toBe('fatal');
});

test('business errors are skipped while argument validation bugs are reported', async () => {
  const deliver = vi.fn(async () => {});
  const send = createOperationalReporter(deliver, () => true);
  send({ ...event, errorName: 'ConvexError' });
  expect(deliver).not.toHaveBeenCalled();
  send({ ...event, message: 'ArgumentValidationError: missing required argument' });
  expect(deliver).toHaveBeenCalledOnce();
  await flush();
});

test('render reporting survives synchronous throws, rejected promises and hostile values', async () => {
  vi.stubGlobal('__APP_ERROR_REPORTER__', () => { throw new Error('reporter failed'); });
  expect(() => reportAppError('render', new Error('original'), 'render')).not.toThrow();
  vi.stubGlobal('__APP_ERROR_REPORTER__', async () => { throw new Error('reporter rejected'); });
  reportAppError('render', new Error('original'), 'render');
  await flush();
  expect(() => reportAppError('render', { toString() { throw new Error('bad value'); } }, 'render')).not.toThrow();
});
