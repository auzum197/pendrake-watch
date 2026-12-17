import type { ReactNode } from "react";
import { TxPools } from "@/components/app/tx-list/tx-pools";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import { formatUsd } from "@/lib/format";
import type { Tx } from "@/lib/ipc";
import { txEnds, txMemos, txTotal, txWithinWallet } from "@/lib/tx";
import { EndList, EndName, ENDS_SHOWN } from "./tx-ends";
import type { TxUsd } from "./tx-detail";
import { ZecValue } from "./zec-value";

export function TxOverview({ tx, usd }: { tx: Tx; usd?: TxUsd }) {
  const masked = useMasked();
  const ends = txEnds(tx);
  const memos = txMemos(tx);
  const total = txTotal(tx);
  const named = memos.length > 1 || ends.length > 1;

  return (
    <section className="flex flex-col gap-7 text-sm">
      {memos.length > 0 && (
        <ul className="flex flex-col gap-5">
          {memos.map((memo) => (
            <li key={memo.id} className="flex flex-col gap-1.5">
              <span className="flex h-4 items-baseline gap-2 text-xs leading-4 whitespace-nowrap text-muted-foreground">
                {named ? (
                  <>
                    Memo with <ZecValue zat={memo.end.zat} /> to{" "}
                    <EndName end={memo.end} />
                    <TxPools pools={memo.end.pools} />
                  </>
                ) : (
                  "Memo"
                )}
              </span>
              <p className="text-base whitespace-pre-wrap wrap-break-word select-text">
                <DiscreetValue kind="memo">{memo.text}</DiscreetValue>
              </p>
            </li>
          ))}
        </ul>
      )}
      {!txWithinWallet(tx) && ends.length > ENDS_SHOWN && (
        <div className="flex flex-col gap-1">
          <h2 className="text-xs text-muted-foreground">
            All {ends.length} recipients
          </h2>
          <EndList ends={ends} />
        </div>
      )}
      <dl className="flex flex-col divide-y divide-border border-t border-border first:-mt-6 first:border-t-0">
        {tx.feeZat !== undefined && (
          <Row
            label={tx.kind === "received" ? "Fee, paid by the sender" : "Fee"}
          >
            <ZecValue zat={BigInt(tx.feeZat)} />
          </Row>
        )}
        {total !== null && (
          <Row label="Total">
            <ZecValue zat={total} />
          </Row>
        )}
        {usd !== undefined && (
          <Row label="Value at the time">
            {usd === null && (
              <span className="text-muted-foreground">No price</span>
            )}
            {typeof usd === "number" && (
              <DiscreetValue kind="usd">{formatUsd(usd)}</DiscreetValue>
            )}
          </Row>
        )}
        <Row label="Block explorer">
          {masked ? (
            <span className="text-muted-foreground">Hidden</span>
          ) : (
            <a
              href={`https://cipherscan.app/tx/${tx.txid}`}
              target="_blank"
              rel="noreferrer"
              className="text-primary underline-offset-4 hover:underline"
            >
              View on Cipherscan
            </a>
          )}
        </Row>
      </dl>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex h-11 items-center justify-between gap-8 whitespace-nowrap">
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
