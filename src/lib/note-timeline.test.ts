import { describe, expect, it } from "vitest";
import type { WalletNote } from "./ipc";
import {
  anchorsOf,
  blockNear,
  formatLifetime,
  groupTimed,
  heldAt,
  moments,
  sortTimed,
  timedNotes,
} from "./note-timeline";

function note(part: Partial<WalletNote>): WalletNote {
  return {
    idx: 0,
    pool: "orchard",
    valueZat: "5",
    status: "unspent",
    height: 100,
    time: 1000,
    txid: "a",
    change: false,
    spentHeight: null,
    spentTime: null,
    ...part,
  };
}

const spent = note({
  txid: "b",
  valueZat: "7",
  status: "spent",
  spentTime: 3000,
  spentHeight: 120,
});

describe("timedNotes", () => {
  it("leaves out a note without a block and keeps equal notes apart", () => {
    const timed = timedNotes([note({}), note({}), note({ time: null })]);
    expect(timed).toHaveLength(2);
    expect(timed[0].id).not.toBe(timed[1].id);
  });

  it("keeps the id of a note when its place in the list changes", () => {
    const [before] = timedNotes([note({ idx: 0 })]);
    const [, after] = timedNotes([spent, note({ idx: 1 })]);
    expect(after.id).toBe(before.id);
  });
});

describe("heldAt", () => {
  it("holds a note from its block up to the block that spent it", () => {
    const timed = timedNotes([spent]);
    expect(heldAt(timed, 999)).toHaveLength(0);
    expect(heldAt(timed, 1000)).toHaveLength(1);
    expect(heldAt(timed, 2999)).toHaveLength(1);
    expect(heldAt(timed, 3000)).toHaveLength(0);
  });
});

describe("moments", () => {
  it("runs the balance and the count through each change", () => {
    expect(moments(timedNotes([note({}), spent]))).toEqual([
      { time: 1000, zat: 12n, count: 2 },
      { time: 3000, zat: 5n, count: 1 },
    ]);
  });
});

describe("blockNear", () => {
  const anchors = anchorsOf([spent], { time: 5000, height: 160 });

  it("is exact at a transaction and proportional between two", () => {
    expect(blockNear(anchors, 1000)).toEqual({ height: 100, exact: true });
    expect(blockNear(anchors, 2000)).toEqual({ height: 110, exact: false });
    expect(blockNear(anchors, 4000)).toEqual({ height: 140, exact: false });
  });

  it("uses the target block time outside them", () => {
    expect(blockNear(anchors, 250)).toEqual({ height: 90, exact: false });
    expect(blockNear(anchors, 5750)).toEqual({ height: 170, exact: false });
    expect(blockNear([], 1)).toBeNull();
  });
});

describe("sortTimed", () => {
  it("puts unspent notes at one end of the spend order, in a stable order", () => {
    const timed = timedNotes([note({ txid: "x" }), spent, note({ txid: "c" })]);
    const ids = (down: boolean) =>
      sortTimed(timed, "spent", down, 9000).map((n) => n.note.txid);
    expect(ids(false)).toEqual(["b", "c", "x"]);
    expect(ids(true)).toEqual(["c", "x", "b"]);
  });
});

describe("groupTimed", () => {
  it("drops empty groups", () => {
    const timed = timedNotes([note({}), note({ txid: "d", change: true })]);
    expect(groupTimed(timed, "pool").map((g) => g.title)).toEqual(["Orchard"]);
    expect(groupTimed(timed, "kind").map((g) => g.title)).toEqual([
      "Received",
      "Change",
    ]);
  });
});

describe("formatLifetime", () => {
  it("counts days", () => {
    expect(formatLifetime(60)).toBe("< 1 day");
    expect(formatLifetime(86_400)).toBe("1 day");
    expect(formatLifetime(864_000)).toBe("10 days");
  });
});
