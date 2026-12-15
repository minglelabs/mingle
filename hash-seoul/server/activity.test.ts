import { expect, it } from 'vitest';
import { Activity } from './activity.ts';

it('adds up walking (not teleports), places reached, the mic\'s time and the counted messages', () => {
  let now = 0;
  const activity = new Activity(() => now);
  activity.moved(9, 360);
  activity.moved(9, 345); // 15 m, at King Sejong
  activity.moved(-34, 425); // a jump across the square: a teleport, not walked
  activity.moved(-34, 420); // 5 m, at the carousel
  activity.message('mic', true);
  now += 4000;
  activity.message('mic', false);
  activity.message('mic', true);
  now += 1000;
  activity.message('chat');
  activity.message('chat');
  activity.message('pos');
  activity.message('ride', false);
  activity.message('ride', true);
  const summary = activity.summary();
  expect(summary.walked).toBe(20);
  expect(summary.mic).toBe(5);
  expect(summary.places).toEqual(expect.arrayContaining(['sejong', 'carousel']));
  expect(summary.acts).toEqual({ chat: 2, ride: 1 });
});
