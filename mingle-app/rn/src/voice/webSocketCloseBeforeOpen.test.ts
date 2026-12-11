import { installWebSocketCloseBeforeOpenFix, withErrorBeforeEarlyClose } from './webSocketCloseBeforeOpen';

// A socket that works the way React Native's does: events are objects of its
// own event classes, and it refuses to dispatch anything else.
class FakeEvent {
  type: string;
  constructor(type: string) {
    this.type = type;
  }
}

class FakeCloseEvent extends FakeEvent {
  code: number;
  reason: string;
  constructor(type: string, init: { code: number; reason: string }) {
    super(type);
    this.code = init.code;
    this.reason = init.reason;
  }
}

class FakeSocket {
  static CLOSED = 3;
  url: string;
  seen: string[] = [];
  private listeners = new Map<string, Array<(event: FakeEvent) => void>>();

  constructor(url: string) {
    this.url = url;
  }

  addEventListener(type: string, listener: (event: FakeEvent) => void) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  dispatchEvent(event: FakeEvent): boolean {
    if (!(event instanceof FakeEvent)) throw new TypeError('parameter 1 is not of type Event');
    this.seen.push(event.type);
    for (const listener of this.listeners.get(event.type) ?? []) listener(event);
    return true;
  }

  // What the phone tells JS.
  nativeOpen() {
    this.dispatchEvent(new FakeEvent('open'));
  }
  nativeClosed(reason = 'Stream end encountered') {
    this.dispatchEvent(new FakeCloseEvent('close', { code: 1001, reason }));
  }
  nativeFailed(message = 'refused') {
    this.dispatchEvent(new FakeEvent('error'));
    this.dispatchEvent(new FakeCloseEvent('close', { code: 1006, reason: message }));
  }
}

describe('a socket that closes before it opened', () => {
  const Fixed = withErrorBeforeEarlyClose(FakeSocket);

  it('tells of an error first, then the close', () => {
    const socket = new Fixed('wss://voice.example/rtc');
    const order: string[] = [];
    let closeReason = '';
    socket.addEventListener('error', () => order.push('error'));
    socket.addEventListener('close', (event) => {
      order.push('close');
      closeReason = (event as FakeCloseEvent).reason;
    });

    socket.nativeClosed();

    expect(order).toEqual(['error', 'close']);
    expect(closeReason).toBe('Stream end encountered');
  });

  it('settles a connection attempt that waits for open or error', async () => {
    // The shape livekit-client waits on: nothing but `open` or `error` ends it.
    const socket = new Fixed('wss://voice.example/rtc');
    const opened = new Promise<string>((resolve, reject) => {
      socket.addEventListener('open', () => resolve('open'));
      socket.addEventListener('error', () => reject(new Error('failed')));
    });

    socket.nativeClosed();

    await expect(opened).rejects.toThrow('failed');
  });

  it('adds nothing to a close after the socket opened', () => {
    const socket = new Fixed('wss://voice.example/rtc');
    socket.nativeOpen();
    socket.nativeClosed('server went away');
    expect(socket.seen).toEqual(['open', 'close']);
  });

  it('adds nothing when the failure was already told', () => {
    const socket = new Fixed('wss://voice.example/rtc');
    socket.nativeFailed();
    expect(socket.seen).toEqual(['error', 'close']);
  });

  it('keeps the class as it was for its users', () => {
    const socket = new Fixed('wss://voice.example/rtc');
    expect(socket).toBeInstanceOf(FakeSocket);
    expect(socket.url).toBe('wss://voice.example/rtc');
    expect(Fixed.CLOSED).toBe(3);
    expect(Fixed.name).toBe('FakeSocket');
  });

  it('still closes when no error event can be made', () => {
    class OddSocket {
      seen: string[] = [];
      dispatchEvent(event: { type?: string }): boolean {
        // Refuses everything that is not its own close event.
        if (!(event instanceof OddClose)) throw new TypeError('not mine');
        this.seen.push(String(event.type));
        return true;
      }
    }
    class OddClose {
      type = 'close';
      constructor(type?: string) {
        // Built as an "error" by the fix: not accepted by the socket.
        if (type === 'error') throw new Error('cannot be built this way');
      }
    }
    const socket = new (withErrorBeforeEarlyClose(OddSocket))();
    expect(socket.dispatchEvent(new OddClose())).toBe(true);
    expect(socket.seen).toEqual(['close']);
  });
});

describe('putting the fix in place', () => {
  it('replaces the socket class once', () => {
    const target: { WebSocket?: unknown } = { WebSocket: FakeSocket };
    expect(installWebSocketCloseBeforeOpenFix(target)).toBe(true);
    const first = target.WebSocket;
    expect(first).not.toBe(FakeSocket);
    expect(installWebSocketCloseBeforeOpenFix(target)).toBe(true);
    expect(target.WebSocket).toBe(first);
  });

  it('does nothing where there is no socket class', () => {
    const target: { WebSocket?: unknown } = {};
    expect(installWebSocketCloseBeforeOpenFix(target)).toBe(false);
    expect(target.WebSocket).toBeUndefined();
  });
});
