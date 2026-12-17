import type { ReactNode } from "react";
import { CopyIcons, useCopy } from "@/components/addresses/address-text";
import { useMasked } from "@/lib/discreet";
import "@/components/addresses/addresses.css";
import "./tx-detail.css";

const LAYOUT =
  "copy-value address-copy inline-flex items-center gap-1.5 whitespace-nowrap";

export function CopyValue({
  text,
  label,
  children,
}: {
  text: string;
  label: string;
  children: ReactNode;
}) {
  const masked = useMasked();
  const { copied, copy } = useCopy(text);

  if (masked) {
    return (
      <span className={LAYOUT}>
        {children}
        <CopyIcons className="size-3.5" />
      </span>
    );
  }

  return (
    <button
      type="button"
      title={text}
      aria-label={label}
      data-copied={copied}
      onClick={copy}
      className={LAYOUT}
    >
      {children}
      <CopyIcons className="size-3.5" />
      <span aria-live="polite" className="sr-only">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}
