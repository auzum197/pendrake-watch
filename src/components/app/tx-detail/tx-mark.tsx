import { createElement, type ReactNode } from "react";
import {
  IconArrowDown,
  IconArrowsExchange,
  IconArrowUp,
  IconRepeat,
  IconShield,
} from "@tabler/icons-react";
import {
  POOL_ICON,
  type PoolGlyph,
  texturePhase,
} from "@/components/pools/pool-tile";
import { useMasked } from "@/lib/discreet";
import type { Pool, Tx } from "@/lib/ipc";
import { txWithinWallet } from "@/lib/tx";
import "./tx-detail.css";

function drawn(strokes: ReactNode): PoolGlyph {
  return function FanIcon({ className }) {
    return (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden
      >
        {strokes}
      </svg>
    );
  };
}

const FanOut = drawn(
  <path d="M12 21.5V2.5M9.5 5 12 2.5 14.5 5M12 19.5C12 14.5 4 17 4 11.5V8M1.5 10.5 4 8l2.5 2.5M12 19.5C12 14.5 20 17 20 11.5V8M17.5 10.5 20 8l2.5 2.5" />,
);

const FanIn = drawn(
  <path d="M12 2.5V21.5M8.5 18 12 21.5l3.5-3.5M4 3V5.5C4 11 12 8.5 12 14M20 3V5.5C20 11 12 8.5 12 14" />,
);

const WITHIN_ICON = {
  poolMove: IconArrowsExchange,
  shield: IconShield,
  sendToSelf: IconRepeat,
};

const isTransparent = (pool: Pool) =>
  pool === "transparent" || pool === "pqTransparent";

function glyphOf(tx: Tx, pools: Pool[], masked: boolean): PoolGlyph {
  const received = tx.kind === "received";
  if (tx.sendKind && tx.sendKind !== "send") return WITHIN_ICON[tx.sendKind];
  if (pools.length > 1) return received ? FanIn : FanOut;
  if (pools.length === 1 && !masked) return POOL_ICON[pools[0]];
  return received ? IconArrowDown : IconArrowUp;
}

export function TxMark({ tx, pools }: { tx: Tx; pools: Pool[] }) {
  const masked = useMasked();
  const received = tx.kind === "received";
  const Direction = received ? IconArrowDown : IconArrowUp;
  const single = pools.length === 1 && !masked && !txWithinWallet(tx);

  const orange = !masked && pools.length > 0 && pools.every(isTransparent);
  return (
    <div aria-hidden className="tx-mark">
      <span
        className={`tx-mark-tile pool-tile size-14 ${orange ? "pool-tile--transparent" : ""}`}
        style={masked || !pools[0] ? undefined : texturePhase(pools[0])}
      >
        {createElement(glyphOf(tx, pools, masked), { className: "size-8" })}
      </span>
      {single && (
        <span
          className={`tx-mark-badge ${received ? "text-green-400" : "text-foreground"}`}
        >
          <Direction className="size-4.5" stroke={2.5} />
        </span>
      )}
    </div>
  );
}
