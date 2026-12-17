import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useMemo,
  useState,
} from "react";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import type { Pool } from "@/lib/ipc";
import {
  type Anchor,
  blockNear,
  type Moment,
  type TimedNote,
} from "@/lib/note-timeline";
import { TimelineDate } from "./timeline-list";

export type Series = { balance: boolean; count: boolean };

const WIDTH = 1000;
const FILL = 92;
const EDGE = 0.02;
const NOW_SNAP = 0.995;

function trace(
  history: Moment[],
  x: (time: number) => number,
  measure: (m: Moment) => number,
) {
  const peak = Math.max(...history.map(measure), 1);
  let line = "M0 100";
  for (const m of history) {
    line += `H${x(m.time).toFixed(2)}V${(100 - (measure(m) / peak) * FILL).toFixed(2)}`;
  }
  line += `H${WIDTH}`;
  return { line, area: `${line}V100Z` };
}

export function TimelineStrip({
  history,
  anchors,
  now,
  at,
  shown,
  series,
  onSeries,
  onMove,
  children,
}: {
  history: Moment[];
  anchors: Anchor[];
  now: number;
  at: number | null;
  shown?: TimedNote;
  series: Series;
  onSeries: (series: Series) => void;
  onMove: (at: number | null) => void;
  children?: ReactNode;
}) {
  const [peek, setPeek] = useState<number | null>(null);

  const first = history[0]?.time ?? now;
  const start = first - Math.max((now - first) * EDGE, 1);
  const span = now - start;
  const share = (time: number) =>
    Math.min(1, Math.max(0, (time - start) / span));
  const left = (time: number) => `${share(time) * 100}%`;

  const timeAt = (e: PointerEvent<HTMLElement>): number | null => {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - box.left) / box.width));
    return ratio > NOW_SNAP ? null : start + ratio * span;
  };

  function onKey(e: KeyboardEvent) {
    const from = at ?? now;
    const steps: Partial<Record<string, number | null>> = {
      ArrowLeft: history.filter((m) => m.time < from).pop()?.time ?? start,
      ArrowRight: history.find((m) => m.time > from)?.time ?? null,
      Home: first,
      End: null,
    };
    if (!(e.key in steps)) return;
    e.preventDefault();
    onMove(steps[e.key] ?? null);
  }

  const toggle = (key: keyof Series) => {
    const next = { ...series, [key]: !series[key] };
    if (next.balance || next.count) onSeries(next);
  };

  return (
    <div className="flex flex-col gap-1 text-xs">
      <div className="flex h-7 items-center gap-2">
        {children}
        <span className="ml-auto text-muted-foreground">Chart</span>
        <SeriesToggle
          label="Balance"
          on={series.balance}
          onClick={() => toggle("balance")}
        />
        <SeriesToggle
          label="Notes"
          on={series.count}
          line={series.balance}
          onClick={() => toggle("count")}
        />
      </div>

      <div className="relative h-5 whitespace-nowrap">
        {shown && (
          <NoteSpan
            shown={shown}
            born={share(shown.born)}
            died={shown.died === null ? null : share(shown.died)}
          />
        )}
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Moment in the wallet's history"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share(at ?? now) * 100)}
        onKeyDown={onKey}
        onMouseDown={(e) => e.preventDefault()}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          setPeek(null);
          onMove(timeAt(e));
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) onMove(timeAt(e));
          else setPeek(timeAt(e) ?? now);
        }}
        onClick={(e) => e.currentTarget.focus()}
        onLostPointerCapture={(e) => e.currentTarget.focus()}
        onPointerLeave={() => setPeek(null)}
        className="relative h-32 cursor-crosshair touch-none overflow-hidden rounded-xl border border-border bg-card outline-none select-none focus-visible:border-foreground/40"
      >
        <Chart history={history} start={start} span={span} series={series} />
        {history.map((m) => (
          <span
            key={m.time}
            className="absolute bottom-0 h-2 w-px bg-muted-foreground"
            style={{ left: left(m.time) }}
          />
        ))}
        {shown && (
          <NoteBar
            pool={shown.note.pool}
            from={share(shown.born)}
            to={share(shown.died ?? now)}
          />
        )}
        {peek !== null && (
          <span
            className="absolute inset-y-0 w-px bg-muted-foreground"
            style={{ left: left(peek) }}
          />
        )}
        <span
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
          style={{ left: left(at ?? now) }}
        />
      </div>

      <div className="grid h-5 grid-cols-3 items-center text-muted-foreground">
        <Stamp time={start} anchors={anchors} />
        <span className="text-center">
          {peek !== null && <Stamp time={peek} anchors={anchors} />}
        </span>
        <button
          type="button"
          disabled={at === null}
          onClick={() => onMove(null)}
          className="justify-self-end underline-offset-4 enabled:hover:text-foreground enabled:hover:underline"
        >
          {at === null ? "Now" : "Back to now"}
        </button>
      </div>
    </div>
  );
}

function Chart({
  history,
  start,
  span,
  series,
}: {
  history: Moment[];
  start: number;
  span: number;
  series: Series;
}) {
  const traces = useMemo(() => {
    const x = (time: number) => ((time - start) / span) * WIDTH;
    return {
      balance: trace(history, x, (m) => Number(m.zat)),
      count: trace(history, x, (m) => m.count),
    };
  }, [history, start, span]);
  const filled = series.balance ? traces.balance : traces.count;

  return (
    <svg
      viewBox={`0 0 ${WIDTH} 100`}
      preserveAspectRatio="none"
      className="absolute inset-0 size-full"
      aria-hidden
    >
      <path d={filled.area} className="fill-foreground/10" />
      {series.balance && series.count && (
        <path
          d={traces.count.line}
          vectorEffect="non-scaling-stroke"
          strokeWidth={1.5}
          className="fill-none stroke-foreground/60"
        />
      )}
    </svg>
  );
}

function NoteBar({ pool, from, to }: { pool: Pool; from: number; to: number }) {
  const masked = useMasked();
  const background = masked ? "var(--muted-foreground)" : `var(--pool-${pool})`;
  return (
    <>
      <span
        className="absolute top-3 h-2 rounded-full"
        style={{
          left: `${from * 100}%`,
          width: `${(to - from) * 100}%`,
          background,
        }}
      />
      <span
        className="absolute inset-y-0 w-0.5 -translate-x-1/2"
        style={{ left: `${from * 100}%`, background }}
      />
    </>
  );
}

function Stamp({ time, anchors }: { time: number; anchors: Anchor[] }) {
  const block = blockNear(anchors, time);
  return (
    <span className="whitespace-nowrap">
      <TimelineDate time={time} />
      {block && (
        <span className="ml-3">
          Block{" "}
          <DiscreetValue kind="block">
            {`${block.exact ? "" : "~"}${block.height.toLocaleString()}`}
          </DiscreetValue>
        </span>
      )}
    </span>
  );
}

function NoteSpan({
  shown,
  born,
  died,
}: {
  shown: TimedNote;
  born: number;
  died: number | null;
}) {
  const inward = born < 0.15;
  return (
    <>
      {(!inward || died === null || died - born > 0.25) && (
        <span
          className={`absolute text-foreground ${inward ? "pl-1" : "-translate-x-full pr-2"}`}
          style={{ left: `${born * 100}%` }}
        >
          Created <TimelineDate time={shown.born} />
        </span>
      )}
      {shown.died !== null && died !== null && (
        <span
          className={`absolute text-muted-foreground ${died > 0.85 && died - born > 0.25 ? "-translate-x-full pr-1" : "pl-2"}`}
          style={{ left: `${died * 100}%` }}
        >
          Spent <TimelineDate time={shown.died} />
        </span>
      )}
    </>
  );
}

function SeriesToggle({
  label,
  on,
  line = false,
  onClick,
}: {
  label: string;
  on: boolean;
  line?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={`flex items-center gap-2 rounded-full border px-3 py-1 transition-colors duration-150 ${
        on
          ? "border-foreground/40 text-foreground"
          : "border-border text-muted-foreground hover:text-foreground"
      }`}
    >
      <span
        className={`w-3 ${line ? "h-0.5 bg-foreground/60" : "h-2 rounded-sm bg-foreground/25"} ${on ? "" : "opacity-40"}`}
      />
      {label}
    </button>
  );
}
