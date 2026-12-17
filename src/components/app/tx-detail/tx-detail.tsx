import { type CSSProperties, type ReactNode, useState } from "react";
import { IconAlertTriangle } from "@tabler/icons-react";
import { UnderlineTabs } from "@/components/app/underline-tabs/underline-tabs";
import { TxFlow } from "@/components/app/tx-flow/tx-flow";
import { TxPools } from "@/components/app/tx-list/tx-pools";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import { formatBlock, formatZec } from "@/lib/format";
import type { Tx } from "@/lib/ipc";
import { animationsEnabled } from "@/lib/motion";
import {
  type TxEnd,
  txEnds,
  txLabel,
  txSources,
  txWithinWallet,
} from "@/lib/tx";
import { CopyValue } from "./copy-value";
import { EndList, EndName, ENDS_SHOWN } from "./tx-ends";
import { TxMark } from "./tx-mark";
import { TxOverview } from "./tx-overview";
import { ZecSign } from "./zec-value";
import "./tx-detail.css";
import "../reveal.css";

type Tab = "overview" | "notes";

const TABS: { value: Tab; label: string }[] = [
  { value: "overview", label: "Overview" },
  { value: "notes", label: "Notes" },
];

const STAGGER_MS = 40;

export type TxUsd = number | null | "loading";

export function TxDetail({ tx, usd }: { tx: Tx; usd?: TxUsd }) {
  const masked = useMasked();
  const [tab, setTab] = useState<Tab>("overview");
  const [reveal] = useState(animationsEnabled);
  const ends = txEnds(tx);
  const listed = !txWithinWallet(tx) && ends.length > 1;

  const step = (n: number): { className: string; style?: CSSProperties } =>
    reveal
      ? {
          className: "reveal-up",
          style: { animationDelay: `${n * STAGGER_MS}ms` },
        }
      : { className: "" };

  return (
    <div className="flex flex-col gap-6">
      <header {...step(0)}>
        <div className="flex flex-col items-center">
          <TxMark tx={tx} pools={[...new Set(ends.flatMap((e) => e.pools))]} />
          <h1 className="mt-6 text-sm leading-5 font-medium text-muted-foreground">
            {txLabel(tx, masked)}
          </h1>
          <p className="mt-2 h-12 font-heading text-5xl leading-none font-semibold tracking-tight whitespace-nowrap tabular-nums">
            <DiscreetValue kind="zec">
              {formatZec(BigInt(tx.valueZat))}
            </DiscreetValue>
            <ZecSign />
          </p>
          <div className="mt-4 flex h-5 items-center text-sm leading-5">
            {!listed && <Route tx={tx} ends={ends} />}
          </div>
        </div>
      </header>

      {tx.unrecognized && (
        <p className="flex items-start gap-2 text-sm text-muted-foreground">
          <IconAlertTriangle
            aria-hidden
            className="mt-0.5 size-4 shrink-0 text-amber-400"
          />
          This version of Pendrake cannot read every part of this transaction.
          The amounts here and your balance may be incomplete.
        </p>
      )}

      <div {...step(1)}>
        {listed && (
          <div className="border-t border-border">
            <EndList
              ends={ends.slice(0, ENDS_SHOWN)}
              more={ends.length - ENDS_SHOWN}
            />
          </div>
        )}
        <dl className="tx-facts border-t border-border pt-4">
          <Fact label="Date">
            <DiscreetValue kind="date">
              {new Date(tx.datetime * 1000).toLocaleString(undefined, {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </DiscreetValue>
          </Fact>
          <Fact label="Block">
            {tx.status === "pending" ? (
              "Pending"
            ) : (
              <DiscreetValue kind="block">
                {formatBlock(tx.blockHeight)}
              </DiscreetValue>
            )}
          </Fact>
          <Fact label="Transaction">
            <CopyValue text={tx.txid} label="Copy transaction id">
              <span className="font-mono">
                <DiscreetValue kind="txid">
                  {`${tx.txid.slice(0, 8)}…${tx.txid.slice(-8)}`}
                </DiscreetValue>
              </span>
            </CopyValue>
          </Fact>
        </dl>
      </div>

      <div {...step(2)}>
        <UnderlineTabs value={tab} options={TABS} onChange={setTab} />
        <div className="mt-6 grid">
          <Panel shown={tab === "overview"}>
            <TxOverview tx={tx} usd={usd} />
          </Panel>
          <Panel shown={tab === "notes"}>
            <TxFlow tx={tx} />
          </Panel>
        </div>
      </div>
    </div>
  );
}

function Route({ tx, ends }: { tx: Tx; ends: TxEnd[] }) {
  if (!txWithinWallet(tx)) {
    return ends.map((end) => (
      <span key={end.id} className="flex items-baseline gap-2">
        <span className="text-muted-foreground">
          {tx.kind === "received" ? "into" : "to"}
        </span>
        <EndName end={end} />
        <TxPools pools={end.pools} />
      </span>
    ));
  }
  const from = txSources(tx);
  const to = tx.movedTo
    ? [tx.movedTo]
    : [...new Set(ends.flatMap((end) => end.pools))];
  return (
    <span className="flex items-baseline gap-1.5">
      {from.length > 0 && <TxPools pools={from} />}
      <span className="text-muted-foreground">to</span>
      <TxPools pools={to} />
    </span>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="h-5 text-sm leading-5 whitespace-nowrap">{children}</dd>
    </div>
  );
}

function Panel({ shown, children }: { shown: boolean; children: ReactNode }) {
  return (
    <div
      inert={!shown}
      className={`col-start-1 row-start-1 min-w-0 ${shown ? "" : "invisible"}`}
    >
      {children}
    </div>
  );
}
