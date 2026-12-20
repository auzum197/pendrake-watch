import {
  useEffect,
  useRef,
  useState,
  type PointerEvent,
  type ReactNode,
} from "react";
import { useMasked } from "@/lib/discreet";
import { animationsEnabled } from "@/lib/motion";
import "./discreet-value.css";

export type DiscreetKind =
  | "zec"
  | "usd"
  | "date"
  | "block"
  | "txid"
  | "address"
  | "memo"
  | "label";

const MASKS: Record<DiscreetKind, string> = {
  zec: "█████",
  usd: "$█████",
  date: "██████",
  block: "███████",
  txid: "████████████",
  address: "████████████████████",
  memo: "███████████████",
  label: "████████",
};

export function maskFor(kind: DiscreetKind): string {
  return MASKS[kind];
}

const frames = new Set<(now: number) => void>();
let raf = 0;

function pump(now: number) {
  for (const cb of Array.from(frames)) cb(now);
  raf = frames.size > 0 ? requestAnimationFrame(pump) : 0;
}

function onFrame(cb: (now: number) => void): () => void {
  frames.add(cb);
  if (raf === 0) raf = requestAnimationFrame(pump);
  return () => {
    frames.delete(cb);
    if (frames.size === 0 && raf !== 0) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
}

const SCRAMBLE_MS = 500;
const ROLL_MS = 40;
const GLYPHS = "0123456789█";

const easeOut = (t: number) => 1 - (1 - t) ** 3;

function scrambleGlyphs(to: string): string {
  return Array.from(to, (c) =>
    c === " " ? " " : GLYPHS.charAt(Math.floor(Math.random() * GLYPHS.length)),
  ).join("");
}

function runScramble(
  to: string,
  set: (text: string) => void,
  done: () => void,
): () => void {
  const t0 = performance.now();
  let lastRoll = -Infinity;
  let glyphs: string[] = [];
  const stop = onFrame((now) => {
    const p = Math.min((now - t0) / SCRAMBLE_MS, 1);
    if (p >= 1) {
      stop();
      done();
      return;
    }
    if (now - lastRoll >= ROLL_MS) {
      glyphs = Array.from(scrambleGlyphs(to));
      lastRoll = now;
    }
    const resolved = Math.floor(easeOut(p) * to.length);
    set(
      Array.from(to, (c, i) =>
        i < resolved || c === " " ? c : glyphs[i],
      ).join(""),
    );
  });
  return stop;
}

// How long a pointer has to stay down before a hidden value peeks. Shared with the
// transaction list's pool stack, so every peek in the app feels the same.
export const PEEK_HOLD_MS = 250;

export function DiscreetMask({
  text,
  className,
}: {
  text: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={`discreet-mask${className ? ` ${className}` : ""}`}
    >
      {maskRuns(text)}
    </span>
  );
}

// One inline box per RUN of identical glyphs rather than per glyph: a masked txid
// is ~48 block characters, and a span apiece turns every row into hundreds of
// atomic layout boxes, which the whole app pays for on every width reflow
// (sidebar spring, window resize). Contiguous runs render identically — the box
// is filled by its background and the glyph advances add up the same.
function maskRuns(text: string): ReactNode[] {
  const runs: ReactNode[] = [];
  let start = 0;
  while (start < text.length) {
    const glyph = text[start];
    let end = start + 1;
    while (end < text.length && text[end] === glyph) end++;
    runs.push(
      <span
        key={start}
        className={glyph === "█" ? "discreet-mask-block" : undefined}
      >
        {text.slice(start, end)}
      </span>,
    );
    start = end;
  }
  return runs;
}

export function DiscreetPeek({
  value,
  mask,
  className,
}: {
  value: string;
  mask: string;
  className?: string;
}) {
  const [peeked, setPeeked] = useState(false);
  const holdTimer = useRef(0);
  const peekedOnce = useRef(false);

  useEffect(() => () => window.clearTimeout(holdTimer.current), []);

  function press(e: PointerEvent) {
    if (e.button !== 0) return;
    window.clearTimeout(holdTimer.current);
    holdTimer.current = window.setTimeout(() => {
      peekedOnce.current = true;
      setPeeked(true);
    }, PEEK_HOLD_MS);
  }

  function release() {
    window.clearTimeout(holdTimer.current);
    setPeeked(false);
  }

  return (
    <span
      className={`tabular-nums discreet-peekable ${className ?? ""}`}
      aria-label="Hidden"
      onPointerDown={press}
      onPointerUp={release}
      onPointerLeave={release}
      onPointerCancel={release}
      style={{ touchAction: "none" }}
    >
      {peeked ? (
        <span
          aria-hidden
          key="peek"
          className={animationsEnabled() ? "discreet-peek-edge" : undefined}
        >
          {value}
        </span>
      ) : (
        <DiscreetMask
          key="mask"
          text={mask}
          className={
            peekedOnce.current && animationsEnabled()
              ? "discreet-peek-edge"
              : undefined
          }
        />
      )}
    </span>
  );
}

const DECIMAL =
  new Intl.NumberFormat().formatToParts(1.1).find((p) => p.type === "decimal")
    ?.value ?? ".";
const NO_GLYPHS: ReadonlySet<string> = new Set();

// One key per glyph: its place counted from the decimal point, and the glyph
// itself. A digit that changes gets a new key, a digit that stays keeps its own,
// also when the amount grows by a digit on either side.
function glyphKeys(text: string): string[] {
  const point = text.lastIndexOf(DECIMAL);
  const anchor = point < 0 ? text.length : point;
  return [...text].map((char, i) => `${anchor - i}:${char}`);
}

// An amount that changes while it is on screen. Only the glyphs that differ from
// the amount before come in again, so the eye lands on the part that moved and
// the rest holds still.
function LiveText({ text }: { text: string }) {
  const [seen, setSeen] = useState(text);
  const [fresh, setFresh] = useState(NO_GLYPHS);
  if (seen !== text) {
    const before = new Set(glyphKeys(seen));
    setSeen(text);
    setFresh(
      animationsEnabled()
        ? new Set(glyphKeys(text).filter((key) => !before.has(key)))
        : NO_GLYPHS,
    );
  }
  const keys = glyphKeys(text);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {[...text].map((char, i) => (
          <span
            key={keys[i]}
            className={
              fresh.has(keys[i]) ? "discreet-glyph-in" : "inline-block"
            }
          >
            {char}
          </span>
        ))}
      </span>
    </>
  );
}

export function DiscreetValue({
  kind,
  children,
  className,
  peekable = true,
  live = false,
}: {
  kind: DiscreetKind;
  children: string;
  className?: string;
  peekable?: boolean;
  /** Bring changed glyphs in with a short fade when the value updates. */
  live?: boolean;
}) {
  const masked = useMasked();
  const target = masked ? MASKS[kind] : children;
  const [frame, setFrame] = useState<string | null>(null);
  const [prev, setPrev] = useState(masked);

  if (prev !== masked) {
    setPrev(masked);
    setFrame(animationsEnabled() ? scrambleGlyphs(target) : null);
  }

  const prevMasked = useRef(masked);
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => () => cancel.current?.(), []);

  useEffect(() => {
    const flipped = prevMasked.current !== masked;
    prevMasked.current = masked;
    if (!flipped) return;
    cancel.current?.();
    if (!animationsEnabled()) {
      setFrame(null);
      return;
    }
    cancel.current = runScramble(target, setFrame, () => {
      cancel.current = null;
      setFrame(null);
    });
  }, [masked, target]);

  const text = frame ?? target;
  if (!masked) {
    return (
      <span className={`tabular-nums ${className ?? ""}`}>
        {live && frame === null ? <LiveText text={text} /> : text}
      </span>
    );
  }
  if (!peekable) {
    return (
      <span className={`tabular-nums ${className ?? ""}`} aria-label="Hidden">
        <DiscreetMask text={text} />
      </span>
    );
  }
  return <DiscreetPeek value={children} mask={text} className={className} />;
}
