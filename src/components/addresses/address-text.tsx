import { useEffect, useRef, useState } from "react";
import { IconCheck, IconCopy } from "@tabler/icons-react";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import { formatTxDate, splitAddress } from "@/lib/format";
import type { AddressKind, Pool } from "@/lib/ipc";

export const KIND_LABEL: Record<AddressKind, string> = {
  unified: "Shielded",
  transparent: "Transparent",
};

export const POOL_LABEL: Record<Pool, string> = {
  orchard: "Orchard",
  sapling: "Sapling",
  ironwood: "Ironwood",
  transparent: "Transparent",
  pqTransparent: "PQ Transparent",
};

export function ShortAddress({ address }: { address: string }) {
  const masked = useMasked();
  const { prefix, head, tail } = splitAddress(address, 8);
  if (masked) {
    return (
      <DiscreetValue kind="address" className="font-mono">
        {address}
      </DiscreetValue>
    );
  }
  return (
    <span className="font-mono">
      <span className="text-brand">{prefix}</span>
      {head}
      {tail && <span className="text-muted-foreground">…</span>}
      {tail}
    </span>
  );
}

export function FullAddress({
  address,
  className,
}: {
  address: string;
  className?: string;
}) {
  const masked = useMasked();
  const { prefix } = splitAddress(address);
  if (masked) {
    return (
      <DiscreetValue kind="address" className={`font-mono ${className ?? ""}`}>
        {address}
      </DiscreetValue>
    );
  }
  return (
    <span className={`break-all font-mono select-text ${className ?? ""}`}>
      <span className="font-semibold">{prefix}</span>
      {address.slice(prefix.length)}
    </span>
  );
}

export function ReceivedDate({ time }: { time: number }) {
  return <DiscreetValue kind="date">{formatTxDate(time)}</DiscreetValue>;
}

export function useCopy(address: string) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    await navigator.clipboard.writeText(address);
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  }

  return { copied, copy };
}

export function CopyIcons({ className = "size-4" }: { className?: string }) {
  return (
    <span className="address-copy-icons">
      <IconCopy className={className} />
      <IconCheck className={className} />
    </span>
  );
}

export function CopyAddress({
  address,
  className,
}: {
  address: string;
  className?: string;
}) {
  const { copied, copy } = useCopy(address);

  return (
    <button
      type="button"
      onClick={copy}
      data-copied={copied}
      className={`address-copy flex h-9 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-lg px-3.5 text-sm font-medium ${className ?? ""}`}
    >
      <CopyIcons />
      {copied ? "Copied" : "Copy address"}
    </button>
  );
}

export function AddressCell({
  address,
  label,
}: {
  address: string;
  label?: string;
}) {
  const masked = useMasked();
  const { copied, copy } = useCopy(address);

  if (masked) {
    return label ? (
      <DiscreetValue kind="label">{label}</DiscreetValue>
    ) : (
      <ShortAddress address={address} />
    );
  }

  return (
    <button
      type="button"
      onClick={copy}
      data-copied={copied}
      aria-label={`Copy address${label ? ` ${label}` : ""}`}
      title="Copy address"
      className="address-cell address-copy flex h-8 cursor-pointer items-center gap-2 text-left"
    >
      <span className="address-cell-stack">
        {label && <span className="address-cell-label truncate">{label}</span>}
        <span className="address-cell-address">
          <ShortAddress address={address} />
        </span>
      </span>
      <CopyIcons />
    </button>
  );
}
