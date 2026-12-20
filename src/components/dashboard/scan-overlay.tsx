import { useState } from "react";
import { type BlockRange, placeOnAxis } from "@/lib/scan-map";
import "./scan-overlay.css";

type Band = BlockRange & { id: string; leaving: boolean };

// The scan drawn over the balance chart, on the chart's own time axis. Ranges
// the scan has not visited are hatched, because the balance there is not known
// yet. Ranges in work are tinted. A range that completes keeps its tint for one
// fade, so the chart under it does not appear in a single step.
export function ScanOverlay({
  open,
  active,
  clock,
  from,
  to,
  scanning,
}: {
  open: BlockRange[];
  active: (BlockRange & { id: string })[];
  clock: (height: number) => number;
  from: number;
  to: number;
  scanning: boolean;
}) {
  const [bands, setBands] = useState<Band[]>([]);
  const [seen, setSeen] = useState("");
  const ids = active.map((b) => b.id).join(" ");
  if (ids !== seen) {
    setSeen(ids);
    setBands([
      ...active.map((b) => ({ ...b, leaving: false })),
      ...bands
        .filter((b) => !b.leaving && !active.some((a) => a.id === b.id))
        .map((b) => ({ ...b, leaving: true })),
    ]);
  }

  return (
    <div className="scan-overlay" data-out={!scanning} aria-hidden>
      {open.map((r) => {
        const at = placeOnAxis(r, clock, from, to);
        return at && <span key={r.start} className="scan-gap" style={at} />;
      })}
      {bands.map((b) => {
        const at = placeOnAxis(b, clock, from, to);
        return (
          at && (
            <span
              key={b.id}
              className={b.leaving ? "scan-band-out" : "scan-band"}
              style={at}
            />
          )
        );
      })}
    </div>
  );
}
