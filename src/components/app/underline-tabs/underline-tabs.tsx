import { useLayoutEffect, useRef, useState } from "react";
import "./underline-tabs.css";

export function UnderlineTabs<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const tabs = useRef<HTMLDivElement>(null);
  const [bar, setBar] = useState<{ left: number; width: number } | null>(null);

  useLayoutEffect(() => {
    const active = tabs.current?.querySelector<HTMLElement>(
      "[aria-pressed=true]",
    );
    if (active) setBar({ left: active.offsetLeft, width: active.offsetWidth });
  }, [value]);

  return (
    <div ref={tabs} className="relative flex gap-7 border-b border-border">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={`pb-2.5 text-sm font-medium transition-colors ${
            option.value === value
              ? "text-foreground"
              : "cursor-pointer text-muted-foreground hover:text-foreground"
          }`}
        >
          {option.label}
        </button>
      ))}
      {bar && (
        <span
          aria-hidden
          className="tabs-underline"
          style={{
            transform: `translateX(${bar.left}px) scaleX(${bar.width})`,
          }}
        />
      )}
    </div>
  );
}
