import { useLayoutEffect, useRef, useState } from "react";
import type { AddressKind } from "@/lib/ipc";
import { KIND_LABEL } from "./address-text";

const KINDS: AddressKind[] = ["unified", "transparent"];

export function AddressTabs({
  kind,
  onChange,
}: {
  kind: AddressKind;
  onChange: (kind: AddressKind) => void;
}) {
  const tabs = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const active = tabs.current?.querySelector<HTMLElement>(
      "[aria-pressed=true]",
    );
    if (active) setBar({ left: active.offsetLeft, width: active.offsetWidth });
  }, [kind]);

  return (
    <div ref={tabs} className="relative flex gap-7 border-b border-border">
      {KINDS.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={option === kind}
          onClick={() => onChange(option)}
          className={`pb-2.5 text-sm font-medium transition-colors ${
            option === kind
              ? "text-foreground"
              : "cursor-pointer text-muted-foreground hover:text-foreground"
          }`}
        >
          {KIND_LABEL[option]}
        </button>
      ))}
      {bar && (
        <span
          aria-hidden
          className="address-tabs-underline"
          style={{
            transform: `translateX(${bar.left}px) scaleX(${bar.width})`,
          }}
        />
      )}
    </div>
  );
}
