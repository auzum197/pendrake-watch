import { ShortAddress } from "@/components/addresses/address-text";
import { TxPools } from "@/components/app/tx-list/tx-pools";
import type { TxEnd } from "@/lib/tx";
import { CopyValue } from "./copy-value";
import { ZecValue } from "./zec-value";
import "./tx-detail.css";

export const ENDS_SHOWN = 3;

export function EndName({ end }: { end: TxEnd }) {
  return end.address ? (
    <CopyValue text={end.address} label="Copy address">
      <ShortAddress address={end.address} />
    </CopyValue>
  ) : (
    <span className="font-sans">This wallet</span>
  );
}

export function EndList({ ends, more = 0 }: { ends: TxEnd[]; more?: number }) {
  return (
    <ul className="tx-ends">
      {ends.map((end) => (
        <li key={end.id} className="tx-end">
          <EndName end={end} />
          <span className="font-sans">
            <TxPools pools={end.pools} />
          </span>
          <span className="justify-self-end">
            <ZecValue zat={end.zat} />
          </span>
        </li>
      ))}
      {more > 0 && (
        <li className="tx-end font-sans text-xs text-muted-foreground">
          <span>{more} more in Overview</span>
        </li>
      )}
    </ul>
  );
}
