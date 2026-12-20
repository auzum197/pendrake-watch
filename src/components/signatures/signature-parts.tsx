import type { ReactNode } from "react";
import { CopyIcons, useCopy } from "@/components/addresses/address-text";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import type { Network, SignatureClaim, WalletAddress } from "@/lib/ipc";

export const CLAIM_LABEL: Record<SignatureClaim, string> = {
  spend: "Spend authority",
  receive: "Receive authority",
};

export const NETWORK_LABEL: Record<Network, string> = {
  mainnet: "Mainnet",
  testnet: "Testnet",
  regtest: "Regtest",
};

export function canSign(address: WalletAddress): boolean {
  return (
    address.kind === "unified" &&
    address.receivers.some((r) => r.pool === "orchard")
  );
}

export function SignatureText({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  const masked = useMasked();
  if (masked) {
    return (
      <DiscreetValue kind="txid" className={`font-mono ${className ?? ""}`}>
        {text}
      </DiscreetValue>
    );
  }
  return (
    <span className={`font-mono break-all select-text ${className ?? ""}`}>
      {text}
    </span>
  );
}

export function Swap({
  states,
}: {
  states: { on: boolean; content: ReactNode }[];
}) {
  return (
    <span className="sig-swap">
      {states.map(({ on, content }, i) => (
        <span key={i} data-on={on} aria-hidden={!on}>
          {content}
        </span>
      ))}
    </span>
  );
}

export function CopySignature({
  text,
  label,
}: {
  text: string;
  label: string;
}) {
  const { copied, copy } = useCopy(text);
  return (
    <button
      type="button"
      onClick={() => void copy()}
      data-copied={copied}
      className="address-copy sig-copy"
    >
      <CopyIcons />
      <Swap
        states={[
          { on: !copied, content: label },
          { on: copied, content: "Copied" },
        ]}
      />
    </button>
  );
}
