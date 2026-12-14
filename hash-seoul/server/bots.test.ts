import { describe, expect, it } from 'vitest';
import { makeBots } from './bots.ts';

const body = (id: number, x: number, z: number, kind = 'guest', lang = 'ko') => ({ id, x, z, r: 0, m: 0 as 0 | 1 | 2, kind, lang });

describe('the AI passers-by', () => {
  it('each has their own name and a home country', () => {
    const bots = makeBots(60, 0);
    expect(new Set(bots.map((bot) => bot.name)).size).toBe(60);
    for (const bot of bots) expect(bot.country).toMatch(/^[A-Z]{2}$/);
  });

  it('stroll on their own when nobody is near', () => {
    const [bot] = makeBots(1, 0);
    const self = body(1, 0, 236, 'bot');
    let moved = 0;
    for (let tick = 0; tick < 600; tick++) if (bot.step(0.1, 1000 + tick * 100, self, [self]).moved) moved++;
    expect(moved).toBeGreaterThan(50);
    expect(Math.hypot(self.x, self.z - 236)).toBeGreaterThan(1);
  });

  it('say hello in a few words, in the language of whoever came close, then stand and face them', () => {
    const [bot] = makeBots(1, 0);
    const self = body(1, 0, 236, 'bot');
    const person = body(2, 0, 233, 'guest', 'ko');
    const first = bot.step(0.1, 5000, self, [self, person]);
    expect(first.say?.lang).toBe('ko');
    expect([...first.say!.text].length).toBeLessThanOrEqual(16);
    expect(self.m).toBe(0);
    // Looking north, at them.
    expect(Math.abs(self.r)).toBeLessThan(0.01);
    // No second hello while they stand there.
    for (let tick = 1; tick < 80; tick++) expect(bot.step(0.1, 5000 + tick * 100, self, [self, person]).say).toBeUndefined();
  });

  it('nobody is greeted by one passer-by after another', () => {
    const [a, b] = makeBots(2, 0);
    const person = body(3, 0, 233);
    const one = body(1, 0, 236, 'bot');
    const two = body(2, 1, 236, 'bot');
    expect(a.step(0.1, 5000, one, [one, two, person]).say).toBeDefined();
    expect(b.step(0.1, 5100, two, [one, two, person]).say).toBeUndefined();
  });

  it('stay with whoever talks to them, and walk on once that person has left', () => {
    const [bot] = makeBots(1, 0);
    const self = body(1, 0, 236, 'bot');
    const person = body(2, 0, 233);
    bot.step(0.1, 5000, self, [self, person]);
    const turns = bot.heard(6000, person.id, '안녕');
    expect(turns[0].role).toBe('user');
    expect(bot.talkingWith(person.id, 20_000)).toBe(true);
    bot.step(0.1, 20_000, self, [self, person]);
    expect(self.m).toBe(0);
    // They leave: the stroll goes on.
    person.x = 80;
    let walked = false;
    for (let tick = 0; tick < 100; tick++) if (bot.step(0.1, 21_000 + tick * 100, self, [self, person]).moved && self.m === 1) walked = true;
    expect(walked).toBe(true);
  });
});
