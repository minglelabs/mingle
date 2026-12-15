import { BREAD_STALL, BUSKING, CAROUSEL, PLACES, SPOTS, TIME_WHEEL } from '../shared/map.ts';

/** What one visit did, kept for the operator's report: how far they walked, where they went, what they tried. No words, no positions. */
export type ActivitySummary = { walked: number; mic: number; places: string[]; acts: Record<string, number> };

type Zone = { id: string; x: number; z: number; r: number };
/** The places a visit is counted at: the landmarks (by their labels), the square's sights, and the gathering spots. */
export const ZONES: Zone[] = [
  ...PLACES.map((place) => ({ id: place.id, x: place.labelX, z: place.labelZ, r: 22 })),
  { id: 'gratitude', x: -24, z: 307, r: 16 },
  { id: 'tree', x: -10, z: 395, r: 12 },
  { id: 'carousel', x: CAROUSEL.x, z: CAROUSEL.z, r: 12 },
  { id: 'bread', x: BREAD_STALL.x, z: BREAD_STALL.z, r: 8 },
  { id: 'busking', x: BUSKING.x, z: BUSKING.z, r: 14 },
  { id: 'time', x: TIME_WHEEL.x, z: TIME_WHEEL.z, r: 12 },
  ...SPOTS.map((spot) => ({ id: 'spot:' + spot.id, x: spot.x, z: spot.z, r: 7 })),
];

/** The messages worth a count (a ride only when they get on). */
const COUNTED = new Set(['chat', 'npc_say', 'jump', 'emote', 'photo', 'heart', 'note_add', 'pastry_send', 'pastry_reply', 'invite', 'accept', 'screen', 'screen_search', 'interpret', 'heart_page', 'notes']);
/** A step longer than this is a teleport (an invitation, a respawn), not walking. */
const STEP_MAX = 25;

export class Activity {
  private walked = 0;
  private micSince: number | null = null;
  private micMs = 0;
  private places = new Set<string>();
  private acts: Record<string, number> = {};
  private last: { x: number; z: number } | null = null;

  constructor(private now = Date.now) {}

  moved(x: number, z: number): void {
    if (this.last) {
      const step = Math.hypot(x - this.last.x, z - this.last.z);
      if (step < STEP_MAX) this.walked += step;
    }
    this.last = { x, z };
    for (const zone of ZONES) if (!this.places.has(zone.id) && Math.hypot(x - zone.x, z - zone.z) < zone.r) this.places.add(zone.id);
  }

  message(type: string, detail?: unknown): void {
    if (type === 'ride' && detail !== true) return;
    if (type === 'mic') {
      if (detail === true && this.micSince === null) this.micSince = this.now();
      if (detail !== true && this.micSince !== null) { this.micMs += this.now() - this.micSince; this.micSince = null; }
      return;
    }
    if (type !== 'ride' && !COUNTED.has(type)) return;
    this.acts[type] = (this.acts[type] ?? 0) + 1;
  }

  summary(): ActivitySummary {
    const mic = this.micMs + (this.micSince === null ? 0 : this.now() - this.micSince);
    return { walked: Math.round(this.walked), mic: Math.round(mic / 1000), places: [...this.places], acts: { ...this.acts } };
  }
}
