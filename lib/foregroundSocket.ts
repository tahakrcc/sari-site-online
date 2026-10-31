type Lifecycle = { isActive: () => boolean; subscribe: (listener: () => void) => () => void };

// Convex's documented webSocketConstructor option lets us stop network traffic
// without destroying the client, query cache, navigation, or pending request IDs.
export function foregroundSocketConstructor(NativeSocket: typeof WebSocket, lifecycle: Lifecycle): typeof WebSocket {
  class ForegroundSocket {
    static readonly CONNECTING = 0;
    static readonly OPEN = 1;
    static readonly CLOSING = 2;
    static readonly CLOSED = 3;
    onopen: WebSocket['onopen'] = null;
    onclose: WebSocket['onclose'] = null;
    onerror: WebSocket['onerror'] = null;
    onmessage: WebSocket['onmessage'] = null;
    private socket?: WebSocket;
    private closed = false;
    private unsubscribe: () => void = () => {};
    constructor(private url: string, private protocols?: string | string[]) {
      this.unsubscribe = lifecycle.subscribe(() => {
        if (lifecycle.isActive()) this.connect();
        else this.socket?.close(1000, 'Application backgrounded');
      });
      this.connect();
    }
    get readyState() { return this.closed ? 3 : this.socket?.readyState ?? 0; }
    private connect() {
      if (this.closed || this.socket || !lifecycle.isActive()) return;
      const socket = new NativeSocket(this.url, this.protocols);
      this.socket = socket;
      socket.onopen = event => {
        if (!lifecycle.isActive()) { socket.close(1000, 'Application backgrounded'); return; }
        this.onopen?.call(this as unknown as WebSocket, event);
      };
      socket.onmessage = event => {
        if (lifecycle.isActive()) this.onmessage?.call(this as unknown as WebSocket, event);
      };
      socket.onerror = event => this.onerror?.call(this as unknown as WebSocket, event);
      socket.onclose = event => {
        this.closed = true;
        this.unsubscribe();
        this.onclose?.call(this as unknown as WebSocket, event);
      };
    }
    send(data: Parameters<WebSocket['send']>[0]) {
      if (!lifecycle.isActive() || !this.socket || this.closed) throw new Error('Application connection is suspended');
      this.socket.send(data);
    }
    close(code?: number, reason?: string) {
      this.unsubscribe();
      if (this.socket) { this.socket.close(code, reason); return; }
      if (this.closed) return;
      this.closed = true;
      // Keep the close asynchronous, as with the native WebSocket implementation.
      void Promise.resolve().then(() => this.onclose?.call(this as unknown as WebSocket,
        { code: code ?? 1000, reason: reason ?? '', wasClean: true } as CloseEvent));
    }
  }
  // This adapter is private to Convex, which consumes these four handlers,
  // send(), and close(); it is not installed as the global browser WebSocket.
  return ForegroundSocket as unknown as typeof WebSocket;
}
