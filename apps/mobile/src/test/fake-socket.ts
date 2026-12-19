type Listener = (...args: unknown[]) => void;

/**
 * Socket.IO istemcisinin sahtesi (ADR-0073 testleri). Test sunucu olaylarını `serverEmit` ile
 * verir, bağlantıyı `open` ile kurar; istemcinin gönderdikleri `emitted` içinde.
 */
export class FakeSocket {
  connected = false;
  readonly emitted: { event: string; payload: unknown }[] = [];
  /** `conversation:watch` onayı. */
  watchAck: unknown = { ok: true, online: true, lastSeenAt: null };
  private readonly listeners = new Map<string, Listener[]>();
  private readonly managerListeners = new Map<string, Listener[]>();
  private readonly anyListeners: Listener[] = [];
  readonly io = {
    on: (event: string, listener: Listener) => {
      this.managerListeners.set(event, [...(this.managerListeners.get(event) ?? []), listener]);
    },
  };

  constructor(
    readonly url: string,
    readonly options: {
      readonly path: string;
      readonly auth: (callback: (data: { ticket: string }) => void) => void;
    },
  ) {}

  on(event: string, listener: Listener) {
    this.listeners.set(event, [...(this.listeners.get(event) ?? []), listener]);
    return this;
  }

  onAny(listener: Listener) {
    this.anyListeners.push(listener);
    return this;
  }

  emit(event: string, payload: unknown, ack?: (response: unknown) => void) {
    this.emitted.push({ event, payload });
    if (ack) ack(this.watchAck);
    return this;
  }

  disconnect() {
    this.connected = false;
    for (const listener of this.listeners.get('disconnect') ?? []) listener();
    return this;
  }

  /** Bilet ister ve bağlanır; dönen bilet. */
  async open(): Promise<string> {
    const ticket = await new Promise<string>((resolve) =>
      this.options.auth((data) => resolve(data.ticket)),
    );
    this.connected = true;
    for (const listener of this.listeners.get('connect') ?? []) listener();
    return ticket;
  }

  serverEmit(event: string, payload: unknown) {
    for (const listener of this.anyListeners) listener(event, payload);
  }

  failReconnect() {
    for (const listener of this.managerListeners.get('reconnect_failed') ?? []) listener();
  }
}

export const sockets: FakeSocket[] = [];

export function createSocket(url: string, options: FakeSocket['options']): FakeSocket {
  const socket = new FakeSocket(url, options);
  sockets.push(socket);
  return socket;
}

export function lastSocket(): FakeSocket {
  const socket = sockets.at(-1);
  if (!socket) throw new Error('Soket açılmadı');
  return socket;
}
