import { Tooltip } from "radix-ui";
import { formatBlock } from "@/lib/format";
import "./sapling-mark.css";

function CautionGlyph() {
  return (
    <svg aria-hidden viewBox="0 0 20 20" className="size-3.75 shrink-0">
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
  const message =
    chainTip + 1 >= closesAt
      ? "Sapling can no longer receive"
      : `Sapling closes at block ${formatBlock(closesAt)}`;

  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>
        <span
          role="img"
          tabIndex={0}
          aria-label={message}
          onClick={onClick}
          className="sapling-mark"
        >
          <CautionGlyph />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content sideOffset={6} className="sapling-tip">
          {message}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
