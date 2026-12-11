import { describe, expect, it } from 'vitest';
import { signSeoulTicket, verifySeoulTicket } from './ticket.ts';

const SECRET = 'test-secret';

describe('entry ticket', () => {
  it('accepts what was signed with the same secret', () => {
    const ticket = signSeoulTicket({ sub: 'guest-0123456789abcdef', kind: 'guest', name: '', exp: 2000 }, SECRET);
    expect(verifySeoulTicket(ticket, SECRET, 1000)).toEqual({ sub: 'guest-0123456789abcdef', kind: 'guest', name: '', exp: 2000 });
  });

  it('refuses another secret, an expired ticket, and a made-up one', () => {
    const ticket = signSeoulTicket({ sub: 'user_12345', kind: 'member', name: 'Mina', exp: 2000 }, SECRET);
    expect(verifySeoulTicket(ticket, 'other', 1000)).toBeNull();
    expect(verifySeoulTicket(ticket, SECRET, 2001)).toBeNull();
    expect(verifySeoulTicket('', SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket('abc.def', SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket(`${ticket}.x`, SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket(ticket, '', 1000)).toBeNull();
  });

  it('refuses a payload whose fields are not what a ticket holds', () => {
    const forge = (payload: unknown) => signSeoulTicket(payload as never, SECRET);
    expect(verifySeoulTicket(forge({ sub: 'x', kind: 'guest', name: '', exp: 2000 }), SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket(forge({ sub: 'user_12345', kind: 'admin', name: '', exp: 2000 }), SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket(forge({ sub: 'user 12345~1.1', kind: 'guest', name: '', exp: 2000 }), SECRET, 1000)).toBeNull();
    expect(verifySeoulTicket(forge({ sub: 'user_12345', kind: 'guest', name: '' }), SECRET, 1000)).toBeNull();
  });

  // The same test vector is checked on the HashChat side (mingle-app/src/server/seoul/seoul.test.ts signs, this verifies the shape).
  it('reads a ticket in the shape HashChat signs', () => {
    const ticket = signSeoulTicket({ sub: 'user_1234', kind: 'member', name: '하늘', exp: 1000 + 6 * 60 * 60 }, 'test-seoul-secret');
    expect(verifySeoulTicket(ticket, 'test-seoul-secret', 1001)?.name).toBe('하늘');
  });
});
