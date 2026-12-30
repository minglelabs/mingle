/**
 * React hands an event in a portal to the portal's React parents too. A
 * message's menu is drawn on the page, over the room, yet belongs to its
 * bubble: the two taps of "Unsend" (ask, then confirm, in one place) reached
 * the bubble as a double tap, folded it, and took the menu away with it
 * (owner, 2026-12-31). Whether this event really happened inside the element.
 */
export function isInsideElement(event: { currentTarget: EventTarget; target: EventTarget }): boolean {
  return (event.currentTarget as Node).contains(event.target as Node)
}
