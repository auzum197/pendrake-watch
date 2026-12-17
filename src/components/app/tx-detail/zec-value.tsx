import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { formatZec } from "@/lib/format";
import "./tx-detail.css";

export function ZecSign() {
  return (
    <svg viewBox="0 0 13 16.4" role="img" aria-label="ZEC" className="zec-sign">
      <path d="M4.9-2.2H8.1V0H13V3.2L4.7 13.2H13V16.4H8.1V18.6H4.9V16.4H0V13.2L8.3 3.2H0V0H4.9z" />
    </svg>
  );
}

export function ZecValue({ zat }: { zat: bigint }) {
  return (
    <span className="font-mono whitespace-nowrap tabular-nums">
      <DiscreetValue kind="zec">{formatZec(zat)}</DiscreetValue>
      <ZecSign />
    </span>
  );
}
