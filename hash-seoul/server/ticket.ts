// The entry ticket: "<base64url JSON>.<base64url HMAC-SHA256>", the same shape
// as a Hash Rush ticket. HashChat signs it (mingle-app/src/server/seoul/seoul.ts)
// and the world server checks it with the same SEOUL_TICKET_SECRET, so a
// visitor's name and whether they are a signed-in member cannot be made up in
// the browser.

import { createHmac, timingSafeEqual } from 'node:crypto';

export type SeoulTicket = {
  /** Who: a HashChat user id, or "guest-..." for a visitor who is not signed in. */
  sub: string;
  kind: 'guest' | 'member';
  /** Display name. Empty for a guest: they pick one on the entry screen. */
  name: string;
  exp: number;
};

export const SEOUL_TICKET_TTL_SEC = 6 * 60 * 60;

const b64url = (input: Buffer | string) => Buffer.from(input).toString('base64').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64url = (input: string) => Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/'), 'base64');

export function signSeoulTicket(payload: SeoulTicket, secret: string): string {
  const body = b64url(JSON.stringify(payload));
  return `${body}.${b64url(createHmac('sha256', secret).update(body).digest())}`;
}

export function verifySeoulTicket(ticket: string, secret: string, nowSec = Math.floor(Date.now() / 1000)): SeoulTicket | null {
  const [body, signature, ...rest] = String(ticket || '').split('.');
  if (!body || !signature || rest.length || !secret) return null;
  const expected = createHmac('sha256', secret).update(body).digest();
  const actual = fromB64url(signature);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const payload = JSON.parse(fromB64url(body).toString('utf8')) as Partial<SeoulTicket>;
    if (typeof payload.sub !== 'string' || !/^[A-Za-z0-9_-]{4,80}$/.test(payload.sub)) return null;
    if (payload.kind !== 'guest' && payload.kind !== 'member') return null;
    if (typeof payload.exp !== 'number' || payload.exp < nowSec) return null;
    return { sub: payload.sub, kind: payload.kind, name: typeof payload.name === 'string' ? payload.name : '', exp: payload.exp };
  } catch {
    return null;
  }
}
