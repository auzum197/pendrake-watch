import { describe, expect, it } from "vitest";
import type { Tx } from "./ipc";
import {
  txEnds,
  txMemos,
  txTotal,
  txUnknownInput,
  txBalanced,
  txLabel,
  txOthers,
  txOutputs,
  txSign,
  txWithinWallet,
} from "./tx";

function tx(part: Partial<Tx>): Tx {
  return {
    txid: "t",
    datetime: 0,
    kind: "sent",
    valueZat: "0",
    netZat: "0",
    status: "confirmed",
    inputs: [],
    counts: [],
    notes: [],
    ...part,
  };
}

describe("txLabel", () => {
  it("names a Received and a Sent transaction by direction", () => {
    expect(txLabel(tx({ kind: "received" }))).toBe("Received");
    expect(txLabel(tx({ sendKind: "send" }))).toBe("Sent");
    expect(txLabel(tx({}))).toBe("Sent");
  });

  it("names a transaction that only moved the Wallet's own funds", () => {
    expect(txLabel(tx({ sendKind: "shield" }))).toBe("Shielded");
    expect(txLabel(tx({ sendKind: "sendToSelf" }))).toBe("Sent to self");
    expect(txLabel(tx({ sendKind: "poolMove", movedTo: "ironwood" }))).toBe(
      "Moved to Ironwood",
    );
  });
});

describe("txSign", () => {
  it("signs only a transaction that changed the balance by its amount", () => {
    expect(txSign(tx({ kind: "received" }))).toBe("+");
    expect(txSign(tx({ sendKind: "send" }))).toBe("−");
    expect(txSign(tx({ sendKind: "shield" }))).toBe("");
    expect(txSign(tx({ sendKind: "poolMove" }))).toBe("");
  });
});

describe("txWithinWallet", () => {
  it("is false for a payment in either direction", () => {
    expect(txWithinWallet(tx({ kind: "received" }))).toBe(false);
    expect(txWithinWallet(tx({ sendKind: "send" }))).toBe(false);
    expect(txWithinWallet(tx({ sendKind: "sendToSelf" }))).toBe(true);
  });
});

describe("txOthers", () => {
  it("counts what the raw transaction holds beyond the Wallet's own", () => {
    const sent = tx({
      inputs: [{ pool: "orchard", valueZat: "5", txid: "a", outputIndex: 0 }],
      notes: [
        { pool: "orchard", direction: "sent", outputIndex: 0, valueZat: "3" },
        {
          pool: "orchard",
          direction: "received",
          outputIndex: 1,
          valueZat: "1",
        },
      ],
      counts: [{ pool: "orchard", inputs: 2, outputs: 2 }],
    });
    expect(txOthers(sent)).toEqual({
      inputs: [{ pool: "orchard", count: 1 }],
      outputs: [],
    });
  });

  it("is empty before the raw transaction has been read", () => {
    expect(txOthers(tx({}))).toEqual({ inputs: [], outputs: [] });
  });
});

describe("txBalanced", () => {
  const parts = {
    inputs: [
      { pool: "orchard" as const, valueZat: "100", txid: "a", outputIndex: 0 },
    ],
    notes: [
      {
        pool: "orchard" as const,
        direction: "sent" as const,
        outputIndex: 0,
        valueZat: "60",
      },
      {
        pool: "orchard" as const,
        direction: "received" as const,
        outputIndex: 1,
        valueZat: "30",
      },
    ],
  };

  it("is true when the readable inputs pay the readable outputs and the fee", () => {
    expect(txBalanced(tx({ ...parts, feeZat: "10" }))).toBe(true);
  });

  it("is false when value is missing or the fee is unknown", () => {
    expect(txBalanced(tx({ ...parts, feeZat: "5" }))).toBe(false);
    expect(txBalanced(tx(parts))).toBe(false);
  });
});

describe("txOutputs", () => {
  it("counts an output to the Wallet's own address once", () => {
    const own = tx({
      feeZat: "10",
      inputs: [{ pool: "orchard", valueZat: "100", txid: "a", outputIndex: 0 }],
      notes: [
        {
          pool: "ironwood",
          direction: "sent",
          outputIndex: 0,
          valueZat: "60",
          recipient: "u1x",
        },
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 0,
          valueZat: "60",
        },
        {
          pool: "orchard",
          direction: "received",
          outputIndex: 0,
          valueZat: "30",
        },
      ],
    });
    expect(txOutputs(own).map((n) => n.valueZat)).toEqual(["60", "30"]);
    expect(txBalanced(own)).toBe(true);
  });
});

const out = (
  valueZat: string,
  outputIndex: number,
  recipient?: string,
): Tx["notes"][number] => ({
  pool: "orchard",
  direction: recipient ? "sent" : "received",
  outputIndex,
  valueZat,
  recipient,
});

describe("txEnds", () => {
  it("has one end for each recipient, largest first, without the change", () => {
    const ends = txEnds(
      tx({
        sendKind: "send",
        notes: [
          out("5", 0, "a"),
          out("9", 1, "b"),
          out("6", 2, "a"),
          out("3", 3),
        ],
      }),
    );
    expect(ends.map((e) => [e.address, e.zat])).toEqual([
      ["a", 11n],
      ["b", 9n],
    ]);
  });

  it("has one end for each Pool a Received transaction landed in", () => {
    const ends = txEnds(
      tx({
        kind: "received",
        notes: [out("5", 0), { ...out("2", 0), pool: "sapling" }],
      }),
    );
    expect(ends.map((e) => [e.pools, e.zat])).toEqual([
      [["orchard"], 5n],
      [["sapling"], 2n],
    ]);
  });

  it("drops zero-value dummies, but keeps a Received note of zero", () => {
    const moved = tx({
      sendKind: "poolMove",
      notes: [{ ...out("8", 0), pool: "ironwood" }, out("0", 1)],
    });
    expect(txEnds(moved).map((e) => e.id)).toEqual(["ironwood"]);
    expect(txEnds(tx({ kind: "received", notes: [out("0", 0)] }))).toHaveLength(
      1,
    );
  });
});

describe("txTotal", () => {
  it("adds the fee to what the recipients got", () => {
    const notes = [out("5", 0, "a"), out("3", 1)];
    expect(txTotal(tx({ sendKind: "send", feeZat: "2", notes }))).toBe(7n);
    expect(txTotal(tx({ sendKind: "send", notes }))).toBeNull();
    expect(txTotal(tx({ sendKind: "shield", feeZat: "2", notes }))).toBeNull();
  });
});

describe("txMemos", () => {
  it("keeps each memo with the note it came on", () => {
    const memos = txMemos(
      tx({ notes: [{ ...out("5", 0, "a"), memo: "hi" }, out("6", 1, "a")] }),
    );
    expect(memos.map((m) => [m.text, m.end.zat, m.end.address])).toEqual([
      ["hi", 5n, "a"],
    ]);
  });
});

describe("txUnknownInput", () => {
  it("is what the known inputs do not cover", () => {
    const inputs = [
      { pool: "orchard" as const, valueZat: "6", txid: "a", outputIndex: 0 },
    ];
    const sent = {
      sendKind: "send" as const,
      inputs,
      notes: [out("5", 0, "a")],
    };
    expect(txUnknownInput(tx({ ...sent, feeZat: "3" }))).toBe(2n);
    expect(txUnknownInput(tx({ ...sent, feeZat: "1" }))).toBeNull();
    expect(
      txUnknownInput(tx({ ...sent, feeZat: "3", unrecognized: true })),
    ).toBeNull();
  });
});

describe("txLabel under Discreet mode", () => {
  it("does not name the Pool", () => {
    const moved = tx({ sendKind: "poolMove", movedTo: "ironwood" });
    expect(txLabel(moved, true)).toBe("Moved between pools");
  });
});
