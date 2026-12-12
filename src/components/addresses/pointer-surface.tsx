import {
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";
import { animationsEnabled } from "@/lib/motion";

const TOP = 48;
const EDGE = 12;
const GAP = 20;
const LEAD = 44;
const TAIL_INSET = 28;

export function PointerSurface({
  open,
  anchor,
  label,
  layoutKey,
  onClose,
  children,
}: {
  open: boolean;
  anchor: HTMLElement | null;
  label: string;
  layoutKey: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const wasOpen = useRef(false);
  const [reduced] = useState(() => !animationsEnabled());

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onDown(e: PointerEvent) {
      const inside = e
        .composedPath()
        .some(
          (node) =>
            node === ref.current ||
            (node instanceof Element && node.classList.contains("address-row")),
        );
      if (!inside) onClose();
    }
    window.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, [open, onClose]);

  useLayoutEffect(() => {
    const el = ref.current;
    const moving = wasOpen.current && open;
    wasOpen.current = open;
    if (!el || !anchor || !open) return;

    function place(panel: HTMLElement, row: HTMLElement) {
      const rect = row.getBoundingClientRect();
      const mid = rect.top + rect.height / 2;
      const height = panel.offsetHeight;
      const top = Math.max(
        TOP,
        Math.min(mid - LEAD, window.innerHeight - height - EDGE),
      );
      const tail = Math.max(
        TAIL_INSET,
        Math.min(mid - top, height - TAIL_INSET),
      );
      const sides = row.closest("ul")?.querySelectorAll("[data-panel-anchor]");
      const edge = Math.max(
        ...Array.from(
          sides ?? [row],
          (side) => side.getBoundingClientRect().right,
        ),
      );
      const left = Math.min(
        edge + GAP,
        window.innerWidth - panel.offsetWidth - EDGE,
      );
      panel.style.translate = `${left}px ${top - TOP}px`;
      panel.style.transformOrigin = `0 ${tail}px`;
      panel.style.setProperty("--tail-y", `${tail}px`);
    }

    el.toggleAttribute("data-moving", moving);
    place(el, anchor);
    const follow = () => {
      el.removeAttribute("data-moving");
      place(el, anchor);
    };
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, true);
    return () => {
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow, true);
    };
  }, [open, anchor, layoutKey]);

  return createPortal(
    <aside
      ref={ref}
      aria-label={label}
      data-open={open}
      data-reduced={reduced ? "" : undefined}
      inert={!open}
      className="address-panel fixed left-0 top-12 z-60 w-80 text-white"
    >
      <span aria-hidden className="address-panel-tail" />
      <div className="address-surface relative overflow-hidden rounded-2xl">
        <span aria-hidden className="address-surface-texture" />
        {children}
      </div>
    </aside>,
    document.body,
  );
}
