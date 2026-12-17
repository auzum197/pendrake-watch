import { type ReactNode, useState } from "react";
import { IconHelpCircle } from "@tabler/icons-react";
import { Tooltip } from "radix-ui";
import "./help-tip.css";

// Opens on hover and focus like any tooltip, and on a click, which a tooltip would
// otherwise close on.
export function HelpTip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <Tooltip.Provider delayDuration={150}>
      <Tooltip.Root open={open} onOpenChange={setOpen}>
        <Tooltip.Trigger asChild>
          <button
            type="button"
            aria-label={label}
            onPointerDown={(e) => e.preventDefault()}
            onClick={(e) => {
              e.preventDefault();
              setOpen(true);
            }}
            className="flex size-7 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-brand"
          >
            <IconHelpCircle className="size-5" stroke={1.75} />
          </button>
        </Tooltip.Trigger>
        <Tooltip.Portal>
          <Tooltip.Content
            side="right"
            align="start"
            sideOffset={4}
            alignOffset={-14}
            arrowPadding={18}
            collisionPadding={12}
            className="help-tip"
          >
            {children}
            <Tooltip.Arrow asChild width={16} height={8}>
              <svg viewBox="0 0 16 8" className="help-tip-arrow">
                <path d="M0 0L6.6 6.6a2 2 0 0 0 2.8 0L16 0" />
              </svg>
            </Tooltip.Arrow>
          </Tooltip.Content>
        </Tooltip.Portal>
      </Tooltip.Root>
    </Tooltip.Provider>
  );
}
