import { type ReactNode, useEffect, useState } from "react";
import "./crossfade.css";

const LEAVE_MS = 240;

export function Crossfade({
  id,
  late = false,
  children,
}: {
  id: string;
  late?: boolean;
  children: ReactNode;
}) {
  const [shown, setShown] = useState({ id, children });
  const [leaving, setLeaving] = useState<typeof shown | null>(null);

  if (id !== shown.id) {
    setLeaving(shown);
    setShown({ id, children });
  }

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null), LEAVE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return (
    <span className="crossfade">
      {leaving && leaving.id !== id && (
        <span key={leaving.id} aria-hidden data-leaving>
          {leaving.children}
        </span>
      )}
      <span key={id} data-late={late}>
        {children}
      </span>
    </span>
  );
}
