import { expect, test } from 'vitest';
import { foregroundSocketConstructor } from './foregroundSocket';

function setup(active = true) {
  const listeners = new Set<() => void>();
  const connections: FakeSocket[] = [];
  class FakeSocket {
    onopen: ((event: Event) => void) | null = null;
    onclose: ((event: CloseEvent) => void) | null = null;
    onmessage: ((event: MessageEvent) => void) | null = null;
    onerror: ((event: Event) => void) | null = null;
    readyState = 0;
    sent: unknown[] = [];
    constructor() { connections.push(this); }
    open() { this.readyState = 1; this.onopen?.({} as Event); }
    send(data: unknown) { this.sent.push(data); }
    close(code = 1000, reason = '') { this.readyState = 3; this.onclose?.({ code, reason, wasClean: true } as CloseEvent); }
    message(data: string) { this.onmessage?.({ data } as MessageEvent); }
  }
  const Socket = foregroundSocketConstructor(FakeSocket as unknown as typeof WebSocket, {
    isActive: () => active,
    subscribe: callback => { listeners.add(callback); return () => listeners.delete(callback); },
  });
  const change = (next: boolean) => { active = next; [...listeners].forEach(listener => listener()); };
  return { Socket, connections, change, listeners };
}

test('background closes live sockets; reconnects cannot access the network until return', () => {
  const { Socket, connections, change } = setup();
  const first = new Socket('wss://example.test');
  connections[0].open();
  first.send('request');
  expect(connections[0].sent).toEqual(['request']);
  change(false);
  expect(first.readyState).toBe(3);
  const retry = new Socket('wss://example.test');
  expect(connections).toHaveLength(1);
  expect(() => retry.send('hidden request')).toThrow();
  change(true);
  expect(connections).toHaveLength(2);
  connections[1].open();
  retry.send('resume');
  expect(connections[1].sent).toEqual(['resume']);
});

test('a deferred connection cancelled during background never opens later', async () => {
  const { Socket, connections, change, listeners } = setup(false);
  const socket = new Socket('wss://example.test');
  let closes = 0;
  socket.onclose = () => { closes++; };
  socket.close();
  await Promise.resolve();
  change(true);
  expect(connections).toHaveLength(0);
  expect(listeners.size).toBe(0);
  expect(closes).toBe(1);
});

test('late messages after background never update application state', () => {
  const { Socket, connections, change } = setup();
  const socket = new Socket('wss://example.test');
  let messages = 0;
  socket.onmessage = () => { messages++; };
  connections[0].open();
  connections[0].message('visible');
  change(false);
  connections[0].message('late');
  expect(messages).toBe(1);
});
