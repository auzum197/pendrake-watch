import { Tooltip } from "radix-ui";
import { formatBlock } from "@/lib/format";
import "./caution-mark.css";

export function CautionGlyph() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 20 20"
      className="caution-glyph size-3.75 shrink-0"
    >
      <path
        d="M10 3.6 17 15.6H3z"
        fill="currentColor"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path
        d="M10 6.9v4.3"
        stroke="#1c1c1e"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
      <circle cx="10" cy="14.1" r="1.1" fill="#1c1c1e" />
    </svg>
  );
}

export const LEGACY_MESSAGE = "Legacy address, not post-quantum secure";

export function CautionMark({
  message,
  onClick,
}: {
  message: string;
  onClick?: () => void;
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <span
          role="img"
          tabIndex={0}
          aria-label={message}
          onClick={onClick}
          className="caution-mark"
        >
          <CautionGlyph />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="caution-tip">
          {message}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

// The Sapling pool takes no new value from the block at `closesAt` (ZIP 219).
export function SaplingMark({
  closesAt,
  chainTip,
  onClick,
}: {
  closesAt: number;
  chainTip: number;
  onClick?: () => void;
}) {
  return (
    <CautionMark
      message={
        chainTip + 1 >= closesAt
          ? "Sapling can no longer receive"
          : `Sapling closes at block ${formatBlock(closesAt)}`
      }
      onClick={onClick}
    />
  );
}
