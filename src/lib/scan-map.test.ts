import { describe, expect, it } from "vitest";
import type { BatchProgress, SyncStatus, Tx } from "@/lib/ipc";
import { blockClock, placeOnAxis, scanMap, unscanned, widen } from "./scan-map";

function tx(blockHeight: number, datetime: number): Tx {
  return {
    txid: `tx-${blockHeight}`,
    datetime,
    blockHeight,
    kind: "received",
    valueZat: "1",
    netZat: "1",
    status: "confirmed",
    inputs: [],
    counts: [],
    notes: [],
  };
}

const syncing: SyncStatus = {
  state: "syncing",
  syncedHeight: 1000,
  chainTip: 1000,
  percent: 30,
};

describe("unscanned", () => {
  it("returns the whole span when nothing is scanned", () => {
    expect(unscanned([], 100, 200)).toEqual([{ start: 100, end: 200 }]);
  });

  it("returns the holes between ranges scanned out of order", () => {
    const scanned = [
      { start: 180, end: 200 },
      { start: 100, end: 120 },
      { start: 140, end: 150 },
    ];
    expect(unscanned(scanned, 100, 200)).toEqual([
      { start: 120, end: 140 },
      { start: 150, end: 180 },
    ]);
  });

  it("ignores scanned blocks outside the span", () => {
    const scanned = [
      { start: 0, end: 110 },
      { start: 190, end: 400 },
    ];
    expect(unscanned(scanned, 100, 200)).toEqual([{ start: 110, end: 190 }]);
  });

  it("returns nothing when the span is covered", () => {
    expect(unscanned([{ start: 50, end: 300 }], 100, 200)).toEqual([]);
  });
});

describe("blockClock", () => {
  const clock = blockClock([tx(200, 20_000), tx(100, 10_000)], 300, 40_000);

  it("is exact at a transaction and at the tip", () => {
    expect(clock(100)).toBe(10_000);
    expect(clock(200)).toBe(20_000);
    expect(clock(300)).toBe(40_000);
  });

  it("interpolates between two known blocks", () => {
    expect(clock(150)).toBe(15_000);
    expect(clock(250)).toBe(30_000);
  });

  it("projects below the first known block at the block spacing", () => {
    expect(clock(90)).toBe(10_000 - 10 * 75);
  });

  it("works with no transactions", () => {
    expect(blockClock([], 300, 40_000)(200)).toBe(40_000 - 100 * 75);
  });
});

describe("widen", () => {
  it("runs from the start to now and holds the last value", () => {
    const points = [
      { key: "start", t: 90, value: 0, label: "" },
      { key: "a", t: 100, value: 2, label: "a" },
      { key: "b", t: 200, value: 5, label: "b" },
    ];
    const wide = widen(points, 50, 400);
    expect(wide.map((p) => [p.t, p.value])).toEqual([
      [50, 0],
      [100, 2],
      [200, 5],
      [400, 5],
    ]);
  });

  it("is a flat zero line when nothing is found", () => {
    expect(widen([], 50, 400).map((p) => [p.t, p.value])).toEqual([
      [50, 0],
      [400, 0],
    ]);
  });
});

describe("scanMap", () => {
  const batch: BatchProgress = {
    id: "400-500",
    start: 400,
    end: 500,
    priority: "Historic",
    outputs: 10,
    phase: "scanning",
    phaseStartedAtMs: 0,
  };

  it("is wide while a large share of the span is not scanned", () => {
    const map = scanMap(
      { ...syncing, scannedRanges: [{ start: 900, end: 1000 }] },
      [batch],
      0,
    );
    expect(map.wide).toBe(true);
    expect(map.open).toEqual([{ start: 0, end: 900 }]);
    expect(map.active).toEqual([{ id: "400-500", start: 400, end: 500 }]);
  });

  it("is not wide for a short catch-up at the tip", () => {
    const map = scanMap(
      { ...syncing, scannedRanges: [{ start: 0, end: 990 }] },
      [],
      0,
    );
    expect(map.wide).toBe(false);
  });

  it("reads one range up to the synced height when none are sent", () => {
    const map = scanMap({ ...syncing, syncedHeight: 250 }, [], 0);
    expect(map.open).toEqual([{ start: 250, end: 1000 }]);
  });

  it("drops batches outside the Wallet's span", () => {
    expect(scanMap(syncing, [batch], 600).active).toEqual([]);
  });
});

describe("placeOnAxis", () => {
  const clock = (height: number) => height * 10;

  it("places a range as a share of the axis", () => {
    expect(placeOnAxis({ start: 25, end: 50 }, clock, 0, 1000)).toEqual({
      left: "25%",
      width: "25%",
    });
  });

  it("clips a range to the axis", () => {
    expect(placeOnAxis({ start: 75, end: 200 }, clock, 0, 1000)).toEqual({
      left: "75%",
      width: "25%",
    });
  });

  it("returns null for a range off the axis", () => {
    expect(placeOnAxis({ start: 200, end: 300 }, clock, 0, 1000)).toBeNull();
  });
});
