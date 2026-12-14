// Who is in a voice talk with whom. People who come within the join radius
// of each other are put in one talk; a talk holds as long as its people stay
// within the (larger) leave radius of somebody else in it, so standing at the
// edge does not flicker in and out. People in the same zone (a gathering spot
// of the map) count as standing next to each other, wherever in it they are:
// a zone is one talk. People who pinned their talk together ("linked", a
// party) count as standing next to each other wherever they are: they stay one
// talk, and strangers who walk up to any of them still join it. No sockets or
// timers here: the instance calls update() a few times a second with
// everybody's position.

export type Point = { id: number; x: number; z: number; zone?: string | null };

export type TalkGroupsOptions = {
  joinRadius: number;
  leaveRadius: number;
  maxSize: number;
  /** How many a talk holds once somebody in it is in a zone (default: maxSize). */
  zoneMaxSize?: number;
  /** A fresh id for a new talk (also names its LiveKit room). */
  newId?: () => string;
  /** People who stay in one talk however far apart they are (a pinned talk). */
  linked?: (a: number, b: number) => boolean;
};

export type TalkUpdate = {
  /** People whose talk changed (joined one, moved to another, or are alone again). */
  moved: number[];
  /** Talks that still exist but gained or lost somebody. */
  touched: string[];
};

export class TalkGroups {
  private readonly options: Required<TalkGroupsOptions>;
  private readonly groupOf = new Map<number, string>();
  private readonly members = new Map<string, Set<number>>();
  private seq = 0;

  constructor(options: TalkGroupsOptions) {
    this.options = { newId: () => `g${(++this.seq).toString(36)}`, zoneMaxSize: options.maxSize, linked: () => false, ...options };
  }

  groupIdOf(id: number): string | null {
    return this.groupOf.get(id) ?? null;
  }

  membersOf(groupId: string): number[] {
    return [...(this.members.get(groupId) ?? [])];
  }

  groupIds(): string[] {
    return [...this.members.keys()];
  }

  private detach(id: number): void {
    const groupId = this.groupOf.get(id);
    if (!groupId) return;
    this.groupOf.delete(id);
    this.members.get(groupId)?.delete(id);
  }

  private attach(id: number, groupId: string): void {
    this.detach(id);
    this.groupOf.set(id, groupId);
    let set = this.members.get(groupId);
    if (!set) {
      set = new Set();
      this.members.set(groupId, set);
    }
    set.add(id);
  }

  update(points: Point[]): TalkUpdate {
    const { joinRadius, leaveRadius, maxSize, zoneMaxSize, newId, linked } = this.options;
    const before = new Map(this.groupOf);
    const sizeBefore = new Map([...this.members].map(([groupId, set]) => [groupId, set.size] as const));
    const byId = new Map(points.map((point) => [point.id, point] as const));
    const sameZone = (a: Point, b: Point) => !!a.zone && a.zone === b.zone;
    const near = (a: Point, b: Point, radius: number) => linked(a.id, b.id) || sameZone(a, b) ||
      (a.zone !== 'carousel' && b.zone !== 'carousel' && (a.x - b.x) ** 2 + (a.z - b.z) ** 2 <= radius * radius);
    /** How many the talk of these people may hold. */
    const room = (...ids: number[]) => (ids.some((id) => byId.get(id)?.zone) ? Math.max(maxSize, zoneMaxSize) : maxSize);

    // 1. People who are gone.
    for (const id of [...this.groupOf.keys()]) {
      if (!byId.has(id)) this.detach(id);
    }

    // 2. A talk that came apart keeps its biggest cluster; the others step out
    //    (and may form a talk of their own in step 3).
    for (const [groupId, set] of [...this.members]) {
      const left = new Set(set);
      const clusters: number[][] = [];
      while (left.size) {
        const first = left.values().next().value as number;
        left.delete(first);
        const cluster = [first];
        for (let index = 0; index < cluster.length; index++) {
          const current = byId.get(cluster[index])!;
          for (const other of [...left]) {
            if (near(current, byId.get(other)!, leaveRadius)) {
              left.delete(other);
              cluster.push(other);
            }
          }
        }
        clusters.push(cluster);
      }
      clusters.sort((a, b) => b.length - a.length || Math.min(...a) - Math.min(...b));
      for (const cluster of clusters.slice(1)) for (const id of cluster) this.detach(id);
      if ((this.members.get(groupId)?.size ?? 0) < 2) {
        for (const id of [...(this.members.get(groupId) ?? [])]) this.detach(id);
        this.members.delete(groupId);
      }
    }

    // 3. Closest pairs first: start a talk, join one, or merge two.
    const pairs: Array<{ a: Point; b: Point; d2: number }> = [];
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        // A pinned talk's people find each other first, then the people of a zone.
        const d2 = linked(points[i].id, points[j].id) ? -1 : sameZone(points[i], points[j]) ? 0 : (points[i].x - points[j].x) ** 2 + (points[i].z - points[j].z) ** 2;
        if (d2 <= joinRadius * joinRadius && near(points[i],points[j],joinRadius)) pairs.push({ a: points[i], b: points[j], d2 });
      }
    }
    pairs.sort((p, q) => p.d2 - q.d2 || p.a.id - q.a.id || p.b.id - q.b.id);
    for (const { a, b } of pairs) {
      const groupA = this.groupOf.get(a.id);
      const groupB = this.groupOf.get(b.id);
      if (groupA && groupB) {
        if (groupA === groupB) continue;
        const setA = this.members.get(groupA)!;
        const setB = this.members.get(groupB)!;
        if (setA.size + setB.size > room(...setA, ...setB)) continue;
        // The smaller talk moves into the bigger one (fewer people reconnect).
        const [into, from] = setA.size >= setB.size ? [groupA, setB] : [groupB, setA];
        for (const id of [...from]) this.attach(id, into);
      } else if (groupA || groupB) {
        const groupId = (groupA || groupB)!;
        if (this.members.get(groupId)!.size >= room(...this.members.get(groupId)!, a.id, b.id)) continue;
        this.attach(groupA ? b.id : a.id, groupId);
      } else {
        const groupId = newId();
        this.attach(a.id, groupId);
        this.attach(b.id, groupId);
      }
    }

    // 4. Nobody talks alone.
    for (const [groupId, set] of [...this.members]) {
      if (set.size >= 2) continue;
      for (const id of [...set]) this.detach(id);
      this.members.delete(groupId);
    }

    const moved: number[] = [];
    for (const point of points) {
      if ((before.get(point.id) ?? null) !== (this.groupOf.get(point.id) ?? null)) moved.push(point.id);
    }
    // Somebody left out of the points (gone, or out of voice talks) was in a talk before: theirs ended.
    for (const id of before.keys()) if (!byId.has(id)) moved.push(id);
    const touched: string[] = [];
    for (const [groupId, set] of this.members) {
      if (sizeBefore.has(groupId) && sizeBefore.get(groupId) !== set.size) touched.push(groupId);
      else if (sizeBefore.has(groupId) && moved.some((id) => before.get(id) === groupId || this.groupOf.get(id) === groupId)) touched.push(groupId);
    }
    return { moved, touched };
  }
}
