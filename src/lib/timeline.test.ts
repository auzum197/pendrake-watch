import { describe, expect, it } from "vitest";
import type { WalletNote } from "./ipc";
import {
  blockNear,
  buildTimeline,
  heldAt,
  sortHeld,
  type Timeline,
} from "./timeline";

const NOW = 100_000;

function note(part: Partial<WalletNote>): WalletNote {
  return {
    idx: 0,
    pool: "orchard",
    valueZat: "10",
    status: "unspent",
    height: 100,
    time: 1_000,
    txid: "aa",
    change: false,
    spentHeight: null,
    spentTime: null,
    ...part,
  };
}

function build(notes: WalletNote[]): Timeline {
  const timeline = buildTimeline(notes, NOW);
  if (!timeline) throw new Error("the timeline is empty");
  return timeline;
}

const spent = note({
  idx: 1,
  valueZat: "30",
  status: "spent",
  time: 2_000,
  height: 110,
  spentTime: 3_000,
  spentHeight: 130,
});
const change = note({ idx: 2, valueZat: "25", time: 3_000, height: 130 });

describe("buildTimeline", () => {
  it("has no timeline before a note confirms", () => {
    expect(buildTimeline([note({ time: null, height: null })], NOW)).toBeNull();
  });

  it("nets the changes of one block into one level", () => {
    expect(build([note({}), spent, change]).levels).toEqual([
      { time: 1_000, zat: 10, count: 1 },
      { time: 2_000, zat: 40, count: 2 },
      { time: 3_000, zat: 35, count: 2 },
    ]);
  });

  it("keeps a note held while its spend is unconfirmed", () => {
    const timeline = build([note({ status: "pending" })]);
    expect(heldAt(timeline, NOW)).toHaveLength(1);
  });
});

describe("heldAt", () => {
  it("swaps a spent note for its change at the block of the spend", () => {
    const timeline = build([spent, change]);
    const ids = (secs: number) => heldAt(timeline, secs).map((n) => n.note.idx);
    expect(ids(1_999)).toEqual([]);
    expect(ids(2_999)).toEqual([1]);
    expect(ids(3_000)).toEqual([2]);
  });
});

describe("blockNear", () => {
  const timeline = build([note({}), spent]);

  it("is exact on a block of a note", () => {
    expect(blockNear(timeline, 2_000)).toBe(110);
  });

  it("estimates between two blocks and past the last one", () => {
    expect(blockNear(timeline, 2_500)).toBe(120);
    expect(blockNear(timeline, 3_750)).toBe(140);
  });
});

describe("sortHeld", () => {
  it("puts unspent notes first by latest spend, in a stable order", () => {
    const { notes, end } = build([change, spent, note({})]);
    const order = sortHeld(notes, "spent", true, end).map((n) => n.note.idx);
    expect(order).toEqual([0, 2, 1]);
  });
});
