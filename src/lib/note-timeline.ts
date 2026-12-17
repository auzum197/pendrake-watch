import type { Pool, WalletNote } from "@/lib/ipc";
import { POOL_NAMES } from "@/lib/pools";

const BLOCK_SECS = 75;
const DAY = 86_400;

export type TimedNote = {
  id: string;
  note: WalletNote;
  zat: bigint;
  born: number;
  died: number | null;
};

export function timedNotes(notes: WalletNote[]): TimedNote[] {
  const seen = new Map<string, number>();
  return notes.flatMap((note) => {
    if (note.time === null) return [];
    const key = `${note.txid}-${note.pool}-${note.valueZat}`;
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    return [
      {
        id: `${key}-${nth}`,
        note,
        zat: BigInt(note.valueZat),
        born: note.time,
        died: note.spentTime,
      },
    ];
  });
}

export function hasValue(n: TimedNote): boolean {
  return n.zat > 0n;
}

export function heldAt(notes: TimedNote[], at: number): TimedNote[] {
  return notes.filter((n) => n.born <= at && (n.died === null || n.died > at));
}

export function sumHeld(notes: TimedNote[]): bigint {
  return notes.reduce((acc, n) => acc + n.zat, 0n);
}

export type Moment = { time: number; zat: bigint; count: number };

export function moments(notes: TimedNote[]): Moment[] {
  const moves = new Map<number, { zat: bigint; count: number }>();
  const move = (time: number, zat: bigint, count: number) => {
    const sum = moves.get(time) ?? { zat: 0n, count: 0 };
    moves.set(time, { zat: sum.zat + zat, count: sum.count + count });
  };
  for (const n of notes) {
    move(n.born, n.zat, 1);
    if (n.died !== null) move(n.died, -n.zat, -1);
  }
  let zat = 0n;
  let count = 0;
  return [...moves]
    .sort(([a], [b]) => a - b)
    .map(([time, sum]) => {
      zat += sum.zat;
      count += sum.count;
      return { time, zat, count };
    });
}

export type Anchor = { time: number; height: number };

export function anchorsOf(notes: WalletNote[], tip?: Anchor): Anchor[] {
  const heights = new Map<number, number>();
  for (const n of notes) {
    if (n.time !== null && n.height !== null) heights.set(n.time, n.height);
    if (n.spentTime !== null && n.spentHeight !== null)
      heights.set(n.spentTime, n.spentHeight);
  }
  if (tip) heights.set(tip.time, tip.height);
  return [...heights]
    .map(([time, height]) => ({ time, height }))
    .sort((a, b) => a.time - b.time);
}

export function blockNear(
  anchors: Anchor[],
  at: number,
): { height: number; exact: boolean } | null {
  if (anchors.length === 0) return null;
  const next = anchors.findIndex((a) => a.time >= at);
  if (next !== -1 && anchors[next].time === at) {
    return { height: anchors[next].height, exact: true };
  }
  const a = next === -1 ? anchors[anchors.length - 1] : anchors[next - 1];
  const b = next === -1 ? undefined : anchors[next];
  if (a && b) {
    const share = (at - a.time) / (b.time - a.time);
    const height = Math.round(a.height + share * (b.height - a.height));
    return { height, exact: false };
  }
  const from = a ?? anchors[0];
  const height = from.height + Math.round((at - from.time) / BLOCK_SECS);
  return { height: Math.max(0, height), exact: false };
}

export type TimelineSort = "amount" | "created" | "lifetime" | "spent";
export type TimelineGroup = "none" | "pool" | "kind";

export function lifetime(n: TimedNote, now: number): number {
  return (n.died ?? now) - n.born;
}

export function formatLifetime(secs: number): string {
  const days = Math.round(secs / DAY);
  if (days < 1) return "< 1 day";
  return days === 1 ? "1 day" : `${days} days`;
}

export function sortTimed(
  notes: TimedNote[],
  by: TimelineSort,
  down: boolean,
  now: number,
): TimedNote[] {
  const rank = (n: TimedNote): number | bigint => {
    switch (by) {
      case "amount":
        return n.zat;
      case "created":
        return n.born;
      case "lifetime":
        return lifetime(n, now);
      case "spent":
        return n.died ?? Number.POSITIVE_INFINITY;
    }
  };
  const turn = down ? -1 : 1;
  return [...notes].sort((a, b) => {
    const x = rank(a);
    const y = rank(b);
    if (x === y) return a.id < b.id ? -1 : 1;
    return x < y ? -turn : turn;
  });
}

export type NoteGroup = { title: string; pool?: Pool; notes: TimedNote[] };

const POOLS: Pool[] = ["ironwood", "orchard", "sapling", "transparent"];

export function groupTimed(notes: TimedNote[], by: TimelineGroup): NoteGroup[] {
  if (by === "none") return [{ title: "", notes }];
  const groups =
    by === "pool"
      ? POOLS.map((pool) => ({
          title: POOL_NAMES[pool],
          pool,
          notes: notes.filter((n) => n.note.pool === pool),
        }))
      : [
          { title: "Received", notes: notes.filter((n) => !n.note.change) },
          { title: "Change", notes: notes.filter((n) => n.note.change) },
        ];
  return groups.filter((g) => g.notes.length > 0);
}
