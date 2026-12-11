// A socket whose connection ends before the WebSocket handshake is done.
//
// Browsers, and Android, tell the page with `error` and then `close`. iOS
// tells it with `close` only (reason "Stream end encountered") when the other
// side ended the connection cleanly: a server or a proxy in front of it that
// accepted the connection and went away, as during a restart.
//
// livekit-client (2.23.0) settles a connection attempt on `open` or `error`.
// With neither, the attempt never ends and keeps the client's connect lock, so
// the next attempt waits for ever: after one such close the call never gets
// its signal back and never says it lost it. The voice goes on, but the phone
// hears of no new speaker, no stage change and no end of the call.
// Seen on an iPhone 11 Pro (2026-12-12): one attempt, then nothing.
//
// The fix makes that close look the way it does everywhere else: an `error`
// event goes out before it.

type AnyEvent = { type?: string };

type SocketLike = {
  // A method, so a socket class with its own event type fits.
  dispatchEvent(event: AnyEvent): boolean;
};

type SocketClass = new (...args: never[]) => SocketLike;

const FIXED = Symbol.for('mingle.webSocketCloseBeforeOpen');

/** The plain event class the socket's own events are built on. */
function eventClassOf(event: AnyEvent): (new (type: string) => AnyEvent) | null {
  let proto: object | null = Object.getPrototypeOf(event);
  let root: object | null = null;
  while (proto && proto !== Object.prototype) {
    root = proto;
    proto = Object.getPrototypeOf(proto);
  }
  const found = (root as { constructor?: unknown } | null)?.constructor;
  return typeof found === 'function' ? (found as new (type: string) => AnyEvent) : null;
}

/** The same socket class, with `error` sent before a `close` that came before `open`. */
export function withErrorBeforeEarlyClose<T extends SocketClass>(Base: T): T {
  if ((Base as unknown as Record<symbol, unknown>)[FIXED]) return Base;
  const Parent = Base as unknown as new (...args: unknown[]) => SocketLike;

  class Fixed extends Parent {
    // Opened, or its failure was already told.
    private settledBeforeClose = false;

    dispatchEvent(event: AnyEvent): boolean {
      const type = event?.type;
      if (type === 'open' || type === 'error') {
        this.settledBeforeClose = true;
      } else if (type === 'close' && !this.settledBeforeClose) {
        this.settledBeforeClose = true;
        try {
          const EventClass = eventClassOf(event);
          if (EventClass) super.dispatchEvent(new EventClass('error'));
        } catch {
          // The close itself must always get through.
        }
      }
      return super.dispatchEvent(event);
    }
  }

  Object.defineProperty(Fixed, FIXED, { value: true });
  Object.defineProperty(Fixed, 'name', { value: (Base as { name?: string }).name || 'WebSocket' });
  return Fixed as unknown as T;
}

/** Puts the fixed socket class in place of the app's `WebSocket`. Safe to call again. */
export function installWebSocketCloseBeforeOpenFix(target: { WebSocket?: unknown } = globalThis): boolean {
  try {
    const current = target.WebSocket;
    if (typeof current !== 'function') return false;
    const fixed = withErrorBeforeEarlyClose(current as SocketClass);
    if (fixed !== current) target.WebSocket = fixed;
    return true;
  } catch {
    return false;
  }
}
