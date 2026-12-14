// The connection to the world server: gets an entry ticket from HashChat (or
// walks in as a guest on a local server), says hello, and afterwards passes
// messages both ways. A dropped connection is retried a few times.

import { PROTOCOL_VERSION, type AvatarLook, type ClientMessage, type InstanceInfo, type ServerMessage } from '../../shared/protocol.ts';
import { config, deviceId, serverHttpUrl } from '../config.ts';

/** `auto`: false when the visitor turned off joining voice talks with whoever is near. */
export type Hello = {
  name: string;
  lang: string;
  country?: string;
  look: AvatarLook;
  interpret?: boolean;
  auto?: boolean;
  /** Asked each time a hello goes out: how many seconds into their dive out of the sky the visitor is, or null when they are not diving in. */
  fall?: () => number | null;
  /** Asked each time a hello goes out: where the visitor already stood (a reload, a dropped connection), or null. */
  back?: () => { x: number; z: number; r: number } | null;
  /** Asked each time a hello goes out: the invitation the visitor walks in by (somebody's code, where they stood), or null. */
  invited?: () => { code: string; near: { x: number; z: number } | null } | null;
};

export type ClientHandlers = {
  onMessage: (message: ServerMessage) => void;
  /** The connection dropped and is being retried (true) or is back (false). */
  onReconnecting: (reconnecting: boolean) => void;
  /** Gave up, or the server said no. */
  onClosed: (reason: 'full' | 'ticket' | 'version' | 'connect') => void;
};

type Ticket = { ticket: string; kind: 'guest' | 'member'; name: string };

const RETRY_DELAYS_MS = [600, 1200, 2500, 5000, 8000];

export class WorldClient {
  private socket: WebSocket | null = null;
  private hello: Hello | null = null;
  private instance: string = 'auto';
  private closedByUs = false;
  private attempt = 0;
  private retryTimer = 0;
  private pingTimer = 0;
  private welcomed = false;
  private ticket: Ticket | null = null;
  private ticketAt = 0;
  private readonly handlers: ClientHandlers;
  /** Round trip to the server, for the debug hook. */
  latencyMs = 0;

  constructor(handlers: ClientHandlers) {
    this.handlers = handlers;
  }

  /** The entry pass: HashChat's when the page was handed one or can ask for one, none on a local server. */
  async fetchTicket(name: string): Promise<Ticket | null> {
    if (config.ticket) return { ticket: config.ticket, kind: 'member', name: '' };
    if (!config.apiUrl) return null;
    if (this.ticket && Date.now() - this.ticketAt < 60 * 60 * 1000) return this.ticket;
    const response = await fetch(`${config.apiUrl}/api/seoul/ticket`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // The HashChat session cookie rides along when this page is served from HashChat's own site.
      credentials: 'include',
      body: JSON.stringify({ deviceId: deviceId(), name }),
    });
    if (!response.ok) throw new Error(`ticket ${response.status}`);
    const data = (await response.json()) as Partial<Ticket>;
    if (typeof data.ticket !== 'string') throw new Error('ticket shape');
    this.ticket = { ticket: data.ticket, kind: data.kind === 'member' ? 'member' : 'guest', name: typeof data.name === 'string' ? data.name : '' };
    this.ticketAt = Date.now();
    return this.ticket;
  }

  /** Auto voice on or off for the hellos still to come (after a dropped connection too). */
  setInterpret(on:boolean){
    if(this.hello)this.hello.interpret=on;
    this.send({t:'interpret',on});
  }
  setAuto(on: boolean): void {
    if (this.hello) this.hello = { ...this.hello, auto: on };
  }

  connect(hello: Hello, instance: string | number = 'auto'): void {
    this.hello = hello;
    this.instance = String(instance);
    this.closedByUs = false;
    this.attempt = 0;
    void this.open();
  }

  private async open(): Promise<void> {
    window.clearTimeout(this.retryTimer);
    const hello = this.hello;
    if (!hello || this.closedByUs) return;
    let query = `instance=${encodeURIComponent(this.instance)}`;
    try {
      const ticket = await this.fetchTicket(hello.name);
      query += ticket ? `&ticket=${encodeURIComponent(ticket.ticket)}` : `&guest=${encodeURIComponent(deviceId())}`;
    } catch {
      this.ticket = null;
      return this.retry('ticket');
    }
    if (this.closedByUs) return;
    let socket: WebSocket;
    try {
      socket = new WebSocket(`${config.serverUrl}/world?${query}`);
    } catch {
      return this.retry('connect');
    }
    this.socket = socket;
    this.welcomed = false;
    let refused: 'full' | 'ticket' | 'version' | null = null;
    socket.onopen = () => {
      const fall = hello.fall?.();
      const back = hello.back?.();
      const invited = hello.invited?.();
      this.send({ t: 'hello', v: PROTOCOL_VERSION, name: hello.name, lang: hello.lang, ...(hello.country ? { country: hello.country } : {}), look: hello.look, interpret:hello.interpret, ...(hello.auto === false ? { auto: false } : {}), ...(typeof fall === 'number' ? { fall: Math.round(fall * 100) / 100 } : {}), ...(back ? { at: back } : {}), ...(invited?.code ? { join: invited.code } : {}), ...(invited?.near ? { near: invited.near } : {}), ...(!back && config.entry.via ? { via: config.entry.via } : {}), ...(!back && config.entry.ref ? { ref: config.entry.ref } : {}) });
    };
    socket.onmessage = (event) => {
      let message: ServerMessage;
      try {
        message = JSON.parse(String(event.data)) as ServerMessage;
      } catch {
        return;
      }
      if (message.t === 'pong') {
        this.latencyMs = Math.max(0, performance.now() - message.ts);
        return;
      }
      if (message.t === 'nope' && (message.code === 'full' || message.code === 'ticket' || message.code === 'version')) refused = message.code;
      if (message.t === 'welcome') {
        this.welcomed = true;
        if (this.attempt > 0) this.handlers.onReconnecting(false);
        this.attempt = 0;
        // Stay on the copy of the map the server put us in, also across reconnects.
        this.instance = String(message.instance);
        window.clearInterval(this.pingTimer);
        this.pingTimer = window.setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 15_000);
      }
      this.handlers.onMessage(message);
    };
    socket.onclose = () => {
      if (this.socket !== socket) return;
      this.socket = null;
      window.clearInterval(this.pingTimer);
      if (this.closedByUs) return;
      if (refused) {
        // A used-up or expired pass: one fresh one is worth a try.
        if (refused === 'ticket' && this.ticket && this.attempt < 1) {
          this.ticket = null;
          return this.retry('ticket');
        }
        this.handlers.onClosed(refused);
        return;
      }
      this.retry('connect');
    };
    socket.onerror = () => undefined;
  }

  private retry(reason: 'connect' | 'ticket'): void {
    if (this.closedByUs) return;
    if (this.attempt >= RETRY_DELAYS_MS.length) {
      this.handlers.onClosed(reason);
      return;
    }
    // Only a visitor who was already inside sees "reconnecting"; a first attempt just keeps the loading screen.
    if (this.welcomed || this.attempt > 0) this.handlers.onReconnecting(true);
    const delay = RETRY_DELAYS_MS[this.attempt++];
    this.retryTimer = window.setTimeout(() => void this.open(), delay);
  }

  send(message: ClientMessage): void {
    const socket = this.socket;
    if (socket && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(message));
  }

  get connected(): boolean {
    return !!this.socket && this.socket.readyState === WebSocket.OPEN && this.welcomed;
  }

  close(): void {
    this.closedByUs = true;
    window.clearTimeout(this.retryTimer);
    window.clearInterval(this.pingTimer);
    const socket = this.socket;
    this.socket = null;
    socket?.close(1000, 'bye');
  }
}

/** The copies of the map and how full each is (the server picker). */
export async function fetchInstances(): Promise<InstanceInfo[]> {
  try {
    const response = await fetch(`${serverHttpUrl()}/instances`, { cache: 'no-store' });
    if (!response.ok) return [];
    const data = (await response.json()) as { instances?: InstanceInfo[] };
    return Array.isArray(data.instances) ? data.instances : [];
  } catch {
    return [];
  }
}
