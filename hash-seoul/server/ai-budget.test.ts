import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { AiBudget } from './ai-budget.ts';

describe('AiBudget', () => {
  it('counts a guest down and says when the allowance is used up', () => {
    const budget = new AiBudget(10);
    expect(budget.state('guest-a', 'guest', true)).toEqual({ available: true, limitSec: 10, usedSec: 0, exhausted: false });
    expect(budget.add('guest-a', 'guest', 4)).toBe(false);
    expect(budget.add('guest-a', 'guest', 5)).toBe(false);
    expect(budget.state('guest-a', 'guest', true).usedSec).toBe(9);
    // The second that crosses the line reports it, exactly once.
    expect(budget.add('guest-a', 'guest', 1)).toBe(true);
    expect(budget.exhausted('guest-a', 'guest')).toBe(true);
    expect(budget.add('guest-a', 'guest', 1)).toBe(false);
    expect(budget.state('guest-a', 'guest', true)).toEqual({ available: true, limitSec: 10, usedSec: 10, exhausted: true });
  });

  it('never limits a member or a demo bot', () => {
    const budget = new AiBudget(10);
    expect(budget.add('user-1', 'member', 1000)).toBe(false);
    expect(budget.exhausted('user-1', 'member')).toBe(false);
    expect(budget.state('user-1', 'member', true)).toEqual({ available: true, limitSec: null, usedSec: 0, exhausted: false });
    expect(budget.add('bot-0-1', 'bot', 1000)).toBe(false);
  });

  it('keeps guests apart', () => {
    const budget = new AiBudget(10);
    budget.add('guest-a', 'guest', 10);
    expect(budget.exhausted('guest-a', 'guest')).toBe(true);
    expect(budget.exhausted('guest-b', 'guest')).toBe(false);
  });

  it('survives a restart through its file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'seoul-budget-'));
    try {
      const first = new AiBudget(10, dir);
      first.add('guest-a', 'guest', 7);
      first.flush();
      const second = new AiBudget(10, dir);
      expect(second.state('guest-a', 'guest', true).usedSec).toBe(7);
      expect(second.add('guest-a', 'guest', 3)).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('stops a network address that keeps coming back as a new guest, until the next day', () => {
    const budget = new AiBudget(10, '', 2); // one address: two guests' worth a day
    let now = Date.parse('2026-12-04T10:00:00Z');
    budget.now = () => now;
    const ip = '203.0.113.7';
    expect(budget.add('guest-a', 'guest', 10, ip)).toBe(true);
    expect(budget.exhausted('guest-b', 'guest', ip)).toBe(false);
    expect(budget.add('guest-b', 'guest', 10, ip)).toBe(true);
    // A third "new" guest from the same address starts with nothing left.
    expect(budget.exhausted('guest-c', 'guest', ip)).toBe(true);
    expect(budget.state('guest-c', 'guest', true, ip)).toEqual({ available: true, limitSec: 10, usedSec: 10, exhausted: true });
    expect(budget.add('guest-c', 'guest', 1, ip)).toBe(false);
    // Somebody else, somewhere else, is not affected.
    expect(budget.exhausted('guest-c', 'guest', '198.51.100.2')).toBe(false);
    now = Date.parse('2026-12-05T00:00:01Z');
    expect(budget.exhausted('guest-c', 'guest', ip)).toBe(false);
  });

  it('has no address ceiling on this computer (development) or when switched off', () => {
    const local = new AiBudget(10, '', 1);
    local.add('guest-a', 'guest', 10, '127.0.0.1');
    expect(local.exhausted('guest-b', 'guest', '127.0.0.1')).toBe(false);
    local.add('guest-b', 'guest', 10, '::1');
    expect(local.exhausted('guest-c', 'guest', '::ffff:127.0.0.1')).toBe(false);
    const off = new AiBudget(10, '', 0);
    off.add('guest-a', 'guest', 10, '203.0.113.7');
    expect(off.exhausted('guest-b', 'guest', '203.0.113.7')).toBe(false);
  });
});
