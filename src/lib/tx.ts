import type { Note, Pool, Tx } from "@/lib/ipc";
import { POOL_NAMES } from "@/lib/pools";

export function txWithinWallet(tx: Tx): boolean {
  return tx.sendKind !== undefined && tx.sendKind !== "send";
}

export function txLabel(tx: Tx, hidePool = false): string {
  switch (tx.sendKind) {
    case "shield":
      return "Shielded";
    case "sendToSelf":
      return "Sent to self";
    case "poolMove":
      return tx.movedTo && !hidePool
        ? `Moved to ${POOL_NAMES[tx.movedTo]}`
        : "Moved between pools";
    default:
      return tx.kind === "received" ? "Received" : "Sent";
  }
}

export type PoolTally = { pool: Pool; count: number };

export function txOutputs(tx: Tx): Note[] {
  const sent = tx.notes.filter((n) => n.direction === "sent");
  const kept = tx.notes.filter(
    (n) =>
      n.direction === "received" &&
      !sent.some((s) => s.pool === n.pool && s.outputIndex === n.outputIndex),
  );
  return [...sent, ...kept];
}

function tally(tx: Tx, side: "inputs" | "outputs"): PoolTally[] {
  const known = side === "inputs" ? tx.inputs : txOutputs(tx);
  return tx.counts
    .map((c) => ({
      pool: c.pool,
      count: c[side] - known.filter((k) => k.pool === c.pool).length,
    }))
    .filter((t) => t.count > 0);
}

export function txOthers(tx: Tx): {
  inputs: PoolTally[];
  outputs: PoolTally[];
} {
  return { inputs: tally(tx, "inputs"), outputs: tally(tx, "outputs") };
}

const sumZat = (parts: { valueZat: string }[]) =>
  parts.reduce((acc, p) => acc + BigInt(p.valueZat), 0n);

export function txBalanced(tx: Tx): boolean {
  if (tx.feeZat === undefined || tx.unrecognized) return false;
  return sumZat(tx.inputs) - sumZat(txOutputs(tx)) === BigInt(tx.feeZat);
}

export function txSign(tx: Tx): string {
  if (txWithinWallet(tx)) return "";
  return tx.kind === "received" ? "+" : "−";
}

export type TxEnd = {
  id: string;
  zat: bigint;
  pools: Pool[];
  address?: string;
};

const poolsIn = (parts: { pool: Pool }[]): Pool[] => [
  ...new Set(parts.map((p) => p.pool)),
];

function endOf(id: string, notes: Note[], address?: string): TxEnd {
  return { id, zat: sumZat(notes), pools: poolsIn(notes), address };
}

function groupNotes(notes: Note[], key: (n: Note) => string) {
  const groups = new Map<string, Note[]>();
  for (const n of notes) groups.set(key(n), [...(groups.get(key(n)) ?? []), n]);
  return [...groups];
}

export function txEnds(tx: Tx): TxEnd[] {
  const outs = txOutputs(tx);
  const paid = txWithinWallet(tx) ? [] : outs.filter((n) => n.recipient);
  if (paid.length > 0) {
    return groupNotes(paid, (n) => n.recipient ?? "")
      .map(([address, notes]) => endOf(address, notes, address))
      .sort((a, b) => Number(b.zat - a.zat));
  }
  const valued = outs.filter((n) => n.valueZat !== "0");
  return groupNotes(valued.length > 0 ? valued : outs, (n) => n.pool).map(
    ([pool, notes]) => endOf(pool, notes),
  );
}

export function txSources(tx: Tx): Pool[] {
  return poolsIn(tx.inputs);
}

export function txTotal(tx: Tx): bigint | null {
  const paid = txEnds(tx).filter((end) => end.address);
  if (paid.length === 0 || tx.feeZat === undefined) return null;
  return paid.reduce((acc, end) => acc + end.zat, BigInt(tx.feeZat));
}

export function txMemos(tx: Tx): { id: string; text: string; end: TxEnd }[] {
  return txOutputs(tx).flatMap((n) => {
    const id = `${n.pool}-${n.outputIndex}`;
    return n.memo
      ? [{ id, text: n.memo, end: endOf(id, [n], n.recipient) }]
      : [];
  });
}

export function txUnknownInput(tx: Tx): bigint | null {
  if (tx.kind !== "sent" || tx.feeZat === undefined || tx.unrecognized) {
    return null;
  }
  const gap = sumZat(txOutputs(tx)) + BigInt(tx.feeZat) - sumZat(tx.inputs);
  return gap > 0n ? gap : null;
}
