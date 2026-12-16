import type { WalletNote } from "@/lib/ipc";

const DAY = 86_400;
const BLOCK_SECS = 75;

export type TimelineNote = {
  note: WalletNote;
  zat: number;
  created: number;
  spent: number | null;
};

export type Level = { time: number; zat: number; count: number };

export type Timeline = {
  notes: TimelineNote[];
  levels: Level[];
  blocks: { time: number; height: number }[];
  start: number;
  end: number;
};

/**
 * The life of every confirmed note, and the balance and note count after each
 * block that changed them. Null when no note is confirmed. A note whose spend is
 * not confirmed is still held.
 */
export function buildTimeline(
  notes: WalletNote[],
  now: number,
): Timeline | null {
  const lives = notes.flatMap((note): TimelineNote[] =>
    note.time === null
      ? []
      : [
          {
            note,
            zat: Number(note.valueZat),
            created: note.time,
            spent: note.status === "spent" ? note.spentTime : null,
          },
        ],
  );
  if (lives.length === 0) return null;

  const changes = new Map<number, { zat: number; count: number }>();
  const heights = new Map<number, number>();
  const change = (
    time: number,
    height: number | null,
    zat: number,
    count: number,
  ) => {
    const sum = changes.get(time) ?? { zat: 0, count: 0 };
    changes.set(time, { zat: sum.zat + zat, count: sum.count + count });
    if (height !== null) heights.set(time, height);
  };
  for (const { note, zat, created, spent } of lives) {
    change(created, note.height, zat, 1);
    if (spent !== null) change(spent, note.spentHeight, -zat, -1);
  }

  let zat = 0;
  let count = 0;
  const levels = [...changes]
    .sort(([a], [b]) => a - b)
    .map(([time, delta]) => {
      zat += delta.zat;
      count += delta.count;
      return { time, zat, count };
    });

  return {
    notes: lives,
    levels,
    blocks: [...heights]
      .map(([time, height]) => ({ time, height }))
      .sort((a, b) => a.time - b.time),
    start: levels[0].time - 7 * DAY,
    end: Math.max(now, levels[levels.length - 1].time),
  };
}

export function heldAt(timeline: Timeline, secs: number): TimelineNote[] {
  return timeline.notes.filter(
    (n) => n.created <= secs && (n.spent === null || n.spent > secs),
  );
}

/** The block near `secs`, estimated between the blocks the notes name. */
export function blockNear({ blocks }: Timeline, secs: number): number | null {
  if (blocks.length === 0) return null;
  const next = blocks.findIndex((b) => b.time >= secs);
  if (next > 0) {
    const a = blocks[next - 1];
    const b = blocks[next];
    const share = (secs - a.time) / (b.time - a.time);
    return Math.round(a.height + share * (b.height - a.height));
  }
  const near = next === 0 ? blocks[0] : blocks[blocks.length - 1];
  return Math.max(1, Math.round(near.height + (secs - near.time) / BLOCK_SECS));
}

export type TimelineSort = "amount" | "created" | "lifetime" | "spent";
export type TimelineGroup = "none" | "pool" | "kind";

export function lifetime(n: TimelineNote, end: number): number {
  return (n.spent ?? end) - n.created;
}

export function sortHeld(
  notes: TimelineNote[],
  sort: TimelineSort,
  descending: boolean,
  end: number,
): TimelineNote[] {
  const rank = (n: TimelineNote) => {
    switch (sort) {
      case "amount":
        return n.zat;
      case "created":
        return n.created;
      case "lifetime":
        return lifetime(n, end);
      case "spent":
        return n.spent ?? Number.MAX_SAFE_INTEGER;
    }
  };
  const dir = descending ? -1 : 1;
  return [...notes].sort(
    (a, b) => (rank(a) - rank(b)) * dir || a.note.idx - b.note.idx,
  );
}

export function totalZat(notes: TimelineNote[]): number {
  return notes.reduce((sum, n) => sum + n.zat, 0);
}
