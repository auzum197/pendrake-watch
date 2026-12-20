import type { BalancePoint } from "@/lib/format";
import type { BatchProgress, SyncStatus, Tx } from "@/lib/ipc";

// A run of blocks from `start` up to but not including `end`, the form the
// daemon sends for scanned ranges and in-flight batches.
export type BlockRange = { start: number; end: number };

const BLOCK_SECONDS = 75;
const WIDE_SHARE = 0.05;

export function unscanned(
  scanned: BlockRange[],
  from: number,
  to: number,
): BlockRange[] {
  const open: BlockRange[] = [];
  let cursor = from;
  for (const r of [...scanned].sort((a, b) => a.start - b.start)) {
    if (r.end <= cursor) continue;
    if (r.start >= to) break;
    if (r.start > cursor) open.push({ start: cursor, end: r.start });
    cursor = r.end;
  }
  if (cursor < to) open.push({ start: cursor, end: to });
  return open;
}

// The time of a block, in unix seconds. Confirmed transactions and the chain
// tip give exact points; heights between them are interpolated, and heights
// below the first one are projected at the target block spacing.
export function blockClock(
  txs: Tx[],
  tip: number,
  now: number,
): (height: number) => number {
  const anchors = txs
    .flatMap((tx) =>
      tx.blockHeight !== undefined && tx.blockHeight < tip
        ? [{ h: tx.blockHeight, t: tx.datetime }]
        : [],
    )
    .sort((a, b) => a.h - b.h);
  anchors.push({ h: tip, t: now });
  return (height) => {
    const first = anchors[0];
    if (height <= first.h) return first.t - (first.h - height) * BLOCK_SECONDS;
    const next = anchors.findIndex((a) => a.h >= height);
    if (next < 0) return now;
    const a = anchors[next - 1];
    const b = anchors[next];
    return a.t + ((height - a.h) / (b.h - a.h || 1)) * (b.t - a.t);
  };
}

// The balance history stretched to run from the Wallet's Birthday to now, so
// the chart has room for every block the scan still has to visit.
export function widen(
  points: BalancePoint[],
  start: number,
  now: number,
): BalancePoint[] {
  const found = points.filter((p) => p.key !== "start" && p.t > start);
  const last = found[found.length - 1];
  return [
    { key: "start", t: Math.floor(start), value: 0, label: "" },
    ...found,
    { key: "now", t: Math.floor(now), value: last?.value ?? 0, label: "" },
  ];
}

export type ScanMap = {
  birthday: number;
  tip: number;
  open: BlockRange[];
  active: (BlockRange & { id: string })[];
  wide: boolean;
};

export function scanMap(
  sync: SyncStatus,
  batches: BatchProgress[],
  birthday: number,
): ScanMap {
  const tip = sync.chainTip;
  const scanned = sync.scannedRanges ?? [
    { start: birthday, end: sync.syncedHeight },
  ];
  const open = unscanned(scanned, birthday, tip);
  const left = open.reduce((sum, r) => sum + r.end - r.start, 0);
  return {
    birthday,
    tip,
    open,
    active: batches
      .filter((b) => b.end > birthday && b.start < tip)
      .map((b) => ({ id: b.id, start: b.start, end: b.end })),
    wide: left / Math.max(1, tip - birthday) > WIDE_SHARE,
  };
}

// Where a block range sits on a time axis, as CSS percentages. Null when the
// range is outside the axis.
export function placeOnAxis(
  range: BlockRange,
  clock: (height: number) => number,
  from: number,
  to: number,
): { left: string; width: string } | null {
  const span = to - from || 1;
  const a = Math.max(0, (clock(range.start) - from) / span);
  const b = Math.min(1, (clock(range.end) - from) / span);
  if (b <= a) return null;
  return { left: `${a * 100}%`, width: `${(b - a) * 100}%` };
}
