import type { ReactNode } from "react";
import { IconMessage2 } from "@tabler/icons-react";
import { Tooltip } from "radix-ui";
import { Link } from "@tanstack/react-router";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import { formatZec, splitAddress } from "@/lib/format";
import type { Pool, Tx } from "@/lib/ipc";
import {
  type PoolTally,
  txBalanced,
  txOthers,
  txOutputs,
  txUnknownInput,
} from "@/lib/tx";
import { TxPools } from "../tx-list/tx-pools";
import "@/components/addresses/caution-mark.css";

const ROW = 44;
const MIN_ROWS = 4;
const WIDTH = 160;
const SQUARE = 16;
const MID = WIDTH / 2;
const PORT = MID - SQUARE / 2;
const OTHERS_SHOWN = 4;

type Strand = {
  id: string;
  pool?: Pool;
  zat?: bigint;
  caption?: ReactNode;
  dim?: boolean;
  source?: string;
  memo?: string;
};

function others(side: string, tallies: PoolTally[], padding: boolean) {
  return tallies.flatMap(({ pool, count }): Strand[] => {
    const shown = Math.min(count, OTHERS_SHOWN);
    const what = padding
      ? "Padding"
      : pool === "transparent" || pool === "pqTransparent"
        ? "Not this wallet's"
        : "Unreadable";
    return Array.from({ length: shown }, (_, i) => ({
      id: `${side}-other-${pool}-${i}`,
      dim: true,
      caption:
        i === shown - 1 && count > shown
          ? `${what}, and ${count - shown} more`
          : what,
    }));
  });
}

function strands(tx: Tx): { inputs: Strand[]; outputs: Strand[] } {
  const other = txOthers(tx);
  const padding = txBalanced(tx);
  const inputs: Strand[] = [
    ...tx.inputs.map((input) => ({
      id: `in-${input.pool}-${input.outputIndex}-${input.txid}`,
      pool: input.pool,
      zat: BigInt(input.valueZat),
      source: input.txid,
    })),
    ...others("in", other.inputs, padding),
  ];
  const outputs: Strand[] = [
    ...txOutputs(tx).map((note) => {
      const change = !note.recipient && tx.kind === "sent";
      return {
        id: `out-${note.pool}-${note.outputIndex}`,
        pool: note.pool,
        zat: BigInt(note.valueZat),
        dim: change,
        memo: note.memo,
        caption: note.recipient ? (
          <NoteAddress address={note.recipient} />
        ) : change ? (
          "Change"
        ) : (
          "This wallet"
        ),
      };
    }),
    ...others("out", other.outputs, padding),
  ];
  if (tx.feeZat !== undefined) {
    outputs.push({
      id: "fee",
      zat: BigInt(tx.feeZat),
      dim: true,
      caption: "Fee",
    });
  }
  return { inputs, outputs };
}

function path(y: number, centre: number): string {
  return `M0 ${y} C${PORT * 0.55} ${y} ${PORT * 0.45} ${centre} ${PORT} ${centre}`;
}

export function TxFlow({ tx }: { tx: Tx }) {
  const masked = useMasked();
  const unknown = txUnknownInput(tx);
  const { inputs, outputs } = strands(tx);
  const height = Math.max(inputs.length, outputs.length, MIN_ROWS) * ROW;
  const centre = height / 2;
  const yOf = (i: number, count: number) =>
    centre + (i - (count - 1) / 2) * ROW;

  const side = (list: Strand[]) =>
    list
      .map((s, i) => ({ s, y: yOf(i, list.length) }))
      .sort((a, b) => Number(b.s.dim ?? false) - Number(a.s.dim ?? false))
      .map(({ s, y }) => (
        <path
          key={s.id}
          d={path(y, centre)}
          strokeWidth={2}
          strokeDasharray={s.zat === undefined ? "4 4" : undefined}
          className="fill-none"
          style={{
            stroke:
              s.pool && !masked
                ? `var(--pool-${s.pool})`
                : "var(--muted-foreground)",
            opacity: s.dim ? 0.4 : 1,
          }}
        />
      ));

  return (
    <Tooltip.Provider delayDuration={150}>
      <section className="flex flex-col gap-4 text-sm">
        <div className="flex items-center" style={{ minHeight: height }}>
          <ul className="flex min-w-0 flex-1 basis-0 flex-col">
            {inputs.map((s) => (
              <StrandRow key={s.id} strand={s} end />
            ))}
          </ul>
          <svg
            aria-hidden
            width={WIDTH}
            height={height}
            viewBox={`0 0 ${WIDTH} ${height}`}
            className="shrink-0"
          >
            <g>{side(inputs)}</g>
            <g transform={`matrix(-1 0 0 1 ${WIDTH} 0)`}>{side(outputs)}</g>
            <rect
              x={PORT}
              y={centre - SQUARE / 2}
              width={SQUARE}
              height={SQUARE}
              rx={4}
              strokeWidth={1.5}
              className="fill-muted stroke-foreground/60"
            />
          </svg>
          <ul className="flex min-w-0 flex-1 basis-0 flex-col">
            {outputs.map((s) => (
              <StrandRow key={s.id} strand={s} />
            ))}
          </ul>
        </div>
        {unknown !== null && (
          <p className="text-xs text-muted-foreground">
            <Amount zat={unknown} /> from a note this wallet does not know
          </p>
        )}
      </section>
    </Tooltip.Provider>
  );
}

function Amount({ zat }: { zat: bigint }) {
  return (
    <span className="font-mono tabular-nums">
      <DiscreetValue kind="zec">{formatZec(zat)}</DiscreetValue>
    </span>
  );
}

function MemoMark({ text }: { text: string }) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <button
          type="button"
          aria-label="Memo"
          className="relative text-muted-foreground transition-colors duration-150 after:absolute after:-inset-2 hover:text-foreground"
        >
          <IconMessage2 className="size-4" />
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content
          side="top"
          sideOffset={6}
          collisionPadding={12}
          className="caution-tip max-w-72 wrap-break-word whitespace-pre-wrap"
        >
          <DiscreetValue kind="memo">{text}</DiscreetValue>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

function NoteAddress({ address }: { address: string }) {
  const masked = useMasked();
  const { prefix, head, tail } = splitAddress(address, 5);
  if (masked) return <DiscreetValue kind="address">{address}</DiscreetValue>;
  return (
    <span className="font-mono text-foreground" title={address}>
      <span className="text-brand">{prefix}</span>
      {head}
      {tail && `…${tail}`}
    </span>
  );
}

function StrandRow({ strand, end = false }: { strand: Strand; end?: boolean }) {
  const text = (
    <>
      {strand.zat !== undefined && (
        <span className="flex h-5 items-center gap-1.5 leading-5 underline-offset-4 group-hover:underline">
          <Amount zat={strand.zat} />
          {strand.memo && <MemoMark text={strand.memo} />}
        </span>
      )}
      <span className="flex h-4 max-w-full items-baseline gap-1.5 text-xs leading-4 text-muted-foreground">
        {strand.caption && <span className="truncate">{strand.caption}</span>}
        {strand.pool && <TxPools pools={[strand.pool]} />}
      </span>
    </>
  );
  const layout = `flex w-full min-w-0 flex-col justify-center px-2 ${end ? "items-end" : "items-start"}`;
  return (
    <li
      className={`flex h-11 min-w-0 items-center ${strand.dim ? "opacity-50" : ""}`}
    >
      {strand.source ? (
        <Link
          to="/tx/$txid"
          params={{ txid: strand.source }}
          title="Open the transaction that created this"
          className={`${layout} group`}
        >
          {text}
        </Link>
      ) : (
        <div className={layout}>{text}</div>
      )}
    </li>
  );
}
