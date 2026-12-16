import {
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
  useRef,
  useState,
} from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Segmented } from "@/components/app/segmented/segmented";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import { formatBlock, formatTxDate, formatZec } from "@/lib/format";
import type { Pool, WalletNote } from "@/lib/ipc";
import { POOL_NAMES } from "@/lib/pools";
import {
  blockNear,
  buildTimeline,
  heldAt,
  type Level,
  lifetime,
  sortHeld,
  type Timeline,
  type TimelineGroup,
  type TimelineNote,
  type TimelineSort,
  totalZat,
} from "@/lib/timeline";
import "./notes.css";

const DAY = 86_400;

const COLUMNS = "timeline-columns grid items-center gap-3 px-2";

const ROW_HEIGHT = 36;

const SORTS: { key: TimelineSort; label: string }[] = [
  { key: "created", label: "Created" },
  { key: "lifetime", label: "Lifetime" },
  { key: "spent", label: "Spent" },
];

const GROUPS: { value: TimelineGroup; label: string }[] = [
  { value: "none", label: "None" },
  { value: "pool", label: "Pool" },
  { value: "kind", label: "Kind" },
];

const POOL_ORDER: Pool[] = ["ironwood", "orchard", "sapling", "transparent"];

const poolColor = (pool: Pool) => `var(--pool-${pool})`;

const kindOf = (n: TimelineNote) => (n.note.change ? "Change" : "Received");

function groupHeld(
  notes: TimelineNote[],
  group: TimelineGroup,
): { title: string; notes: TimelineNote[] }[] {
  switch (group) {
    case "none":
      return [{ title: "", notes }];
    case "pool":
      return POOL_ORDER.map((pool) => ({
        title: POOL_NAMES[pool],
        notes: notes.filter((n) => n.note.pool === pool),
      }));
    case "kind":
      return ["Received", "Change"].map((title) => ({
        title,
        notes: notes.filter((n) => kindOf(n) === title),
      }));
  }
}

function days(secs: number): string {
  const count = Math.round(secs / DAY);
  return count === 1 ? "1 day" : `${count.toLocaleString()} days`;
}

function Zec({ zat }: { zat: number }) {
  return <DiscreetValue kind="zec">{formatZec(BigInt(zat))}</DiscreetValue>;
}

function DateValue({ secs }: { secs: number }) {
  return <DiscreetValue kind="date">{formatTxDate(secs)}</DiscreetValue>;
}

export function NotesTimeline({ notes }: { notes: WalletNote[] }) {
  const [now] = useState(() => Date.now() / 1000);
  const timeline = buildTimeline(notes, now);
  if (!timeline) {
    return (
      <p className="text-sm text-muted-foreground">No confirmed notes yet.</p>
    );
  }
  return <TimelineView timeline={timeline} />;
}

function TimelineView({ timeline }: { timeline: Timeline }) {
  const { end } = timeline;
  const [picked, setPicked] = useState<number | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const [pinned, setPinned] = useState<number | null>(null);
  const [sort, setSort] = useState<TimelineSort>("amount");
  const [descending, setDescending] = useState(true);
  const [group, setGroup] = useState<TimelineGroup>("none");

  const at = picked ?? end;
  const held = sortHeld(heldAt(timeline, at), sort, descending, end);
  const marked = hovered ?? pinned;
  const shown = timeline.notes.find((n) => n.note.idx === marked);

  function pickSort(key: TimelineSort) {
    if (key === sort) setDescending((d) => !d);
    else {
      setSort(key);
      setDescending(true);
    }
  }

  const head = (key: TimelineSort, label: string) => (
    <button
      key={key}
      type="button"
      onClick={() => pickSort(key)}
      aria-pressed={key === sort}
      className={`flex items-center gap-1 text-left transition-colors hover:text-foreground ${key === sort ? "text-foreground" : ""}`}
    >
      {label}
      {key === sort && <span aria-hidden>{descending ? "↓" : "↑"}</span>}
    </button>
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-wrap items-end gap-6">
        <Figure label="Held on">
          <DateValue secs={at} />
        </Figure>
        <Figure label="Block, about">
          <DiscreetValue kind="block">
            {formatBlock(blockNear(timeline, at) ?? undefined)}
          </DiscreetValue>
        </Figure>
        <Figure label="Balance">
          <Zec zat={totalZat(held)} />
        </Figure>
        <Figure label="Notes">{held.length.toLocaleString()}</Figure>
        <div className="ml-auto flex items-center gap-3">
          <span className="text-xs text-muted-foreground">Group</span>
          <div className="w-64">
            <Segmented
              value={group}
              onChange={setGroup}
              options={GROUPS}
              tone="neutral"
            />
          </div>
        </div>
      </header>

      <div className="overflow-x-auto">
        <div className="flex min-w-2xl flex-col gap-2">
          <div className={`${COLUMNS} text-xs text-muted-foreground`}>
            <span />
            {head("amount", "Amount")}
            <span>Pool</span>
            <span>Kind</span>
            {SORTS.map((s) => head(s.key, s.label))}
          </div>
          <HeldList
            groups={groupHeld(held, group)}
            end={end}
            pinned={pinned}
            onHover={setHovered}
            onPin={(idx) => setPinned(idx === pinned ? null : idx)}
          />
        </div>
      </div>

      <TimelineChart
        timeline={timeline}
        at={at}
        shown={shown}
        onPick={setPicked}
      />
    </div>
  );
}

function Figure({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="font-mono text-lg tabular-nums">{children}</span>
    </div>
  );
}

type Row =
  | { key: string; title: string; notes: TimelineNote[] }
  | { key: number; held: TimelineNote };

function HeldList({
  groups,
  end,
  pinned,
  onHover,
  onPin,
}: {
  groups: { title: string; notes: TimelineNote[] }[];
  end: number;
  pinned: number | null;
  onHover: (idx: number | null) => void;
  onPin: (idx: number) => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const rows = groups.flatMap(({ title, notes }): Row[] => {
    if (notes.length === 0) return [];
    const list = notes.map((held) => ({ key: held.note.idx, held }));
    return title ? [{ key: title, title, notes }, ...list] : list;
  });
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => ROW_HEIGHT,
    overscan: 8,
    getItemKey: (i) => rows[i].key,
  });

  return (
    <div ref={scrollRef} className="h-80 overflow-y-auto">
      {rows.length === 0 && (
        <p className="px-2 text-sm text-muted-foreground">
          The wallet held no notes at this point.
        </p>
      )}
      <div
        className="relative"
        style={{ height: virtualizer.getTotalSize() }}
        onPointerLeave={() => onHover(null)}
      >
        {virtualizer.getVirtualItems().map((item) => {
          const row = rows[item.index];
          return (
            <div
              key={item.key}
              className="absolute inset-x-0 top-0"
              style={{
                height: ROW_HEIGHT,
                transform: `translateY(${item.start}px)`,
              }}
            >
              {"held" in row ? (
                <HeldRow
                  held={row.held}
                  end={end}
                  pinned={row.key === pinned}
                  onHover={onHover}
                  onPin={onPin}
                />
              ) : (
                <h3 className="flex h-full items-center gap-3 px-2 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {row.title}
                  </span>
                  <span>
                    {row.notes.length.toLocaleString()}{" "}
                    {row.notes.length === 1 ? "note" : "notes"}
                  </span>
                  <span className="font-mono tabular-nums">
                    <Zec zat={totalZat(row.notes)} />
                  </span>
                </h3>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function HeldRow({
  held,
  end,
  pinned,
  onHover,
  onPin,
}: {
  held: TimelineNote;
  end: number;
  pinned: boolean;
  onHover: (idx: number | null) => void;
  onPin: (idx: number) => void;
}) {
  const { note, zat, created, spent } = held;
  return (
    <button
      type="button"
      aria-pressed={pinned}
      onPointerEnter={() => onHover(note.idx)}
      onClick={() => onPin(note.idx)}
      className={`${COLUMNS} h-full w-full rounded-md text-left text-xs text-muted-foreground transition-colors hover:bg-muted ${pinned ? "bg-muted" : ""}`}
    >
      <span
        className={`h-4 rounded-full ${note.change ? "opacity-45" : ""}`}
        style={{ background: poolColor(note.pool) }}
      />
      <span
        className={`font-mono text-sm tabular-nums ${note.change ? "" : "text-foreground"}`}
      >
        <Zec zat={zat} />
      </span>
      <span>{POOL_NAMES[note.pool]}</span>
      <span>{kindOf(held)}</span>
      <span>
        <DateValue secs={created} />
      </span>
      <span className="tabular-nums">
        <DiscreetValue kind="date">{days(lifetime(held, end))}</DiscreetValue>
      </span>
      <span>{spent === null ? "Unspent" : <DateValue secs={spent} />}</span>
    </button>
  );
}

type Series = "balance" | "count";

function tracePath(
  levels: Level[],
  measure: (level: Level) => number,
  x: (secs: number) => number,
): { line: string; area: string } {
  const peak = levels.reduce((max, l) => Math.max(max, measure(l)), 1);
  const steps = levels
    .map((l) => `H${x(l.time)} V${100 - (measure(l) / peak) * 92}`)
    .join(" ");
  const line = `M0 100 ${steps} H1000`;
  return { line, area: `${line} V100 Z` };
}

function TimelineChart({
  timeline,
  at,
  shown,
  onPick,
}: {
  timeline: Timeline;
  at: number;
  shown: TimelineNote | undefined;
  onPick: (secs: number | null) => void;
}) {
  const { levels, start, end } = timeline;
  const masked = useMasked();
  const [peek, setPeek] = useState<number | null>(null);
  const [series, setSeries] = useState({ balance: true, count: false });

  const share = (secs: number) => (secs - start) / (end - start);
  const pct = (secs: number) => `${share(secs) * 100}%`;
  const x = (secs: number) => share(secs) * 1000;
  const balance = tracePath(levels, (l) => l.zat, x);
  const count = tracePath(levels, (l) => l.count, x);
  const ticks = levels.map((l) => `M${x(l.time)} 100 V94`).join(" ");

  function toggle(key: Series) {
    setSeries((on) => {
      const next = { ...on, [key]: !on[key] };
      return next.balance || next.count ? next : on;
    });
  }

  function secsAt(e: PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const ratio = (e.clientX - box.left) / box.width;
    return start + Math.max(0, Math.min(1, ratio)) * (end - start);
  }

  function onKeyDown(e: KeyboardEvent) {
    const target = {
      ArrowLeft: () => levels.filter((l) => l.time < at).pop()?.time ?? start,
      ArrowRight: () => levels.find((l) => l.time > at)?.time ?? null,
      Home: () => start,
      End: () => null,
    }[e.key];
    if (!target) return;
    e.preventDefault();
    onPick(target());
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-6 text-xs">
        <div className="relative h-4 min-w-0 flex-1">
          {shown && (
            <span
              className="absolute flex gap-3 whitespace-nowrap"
              style={{
                left: pct(shown.created),
                transform: `translateX(-${pct(shown.created)})`,
              }}
            >
              <span>
                Created <DateValue secs={shown.created} />
              </span>
              {shown.spent !== null && (
                <span className="text-muted-foreground">
                  Spent <DateValue secs={shown.spent} />
                </span>
              )}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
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
      </div>

      <div
        role="slider"
        tabIndex={0}
        aria-label="Point in time"
        aria-valuemin={Math.round(start)}
        aria-valuemax={Math.round(end)}
        aria-valuenow={Math.round(at)}
        aria-valuetext={masked ? "Hidden" : formatTxDate(at)}
        className="relative h-36 cursor-crosshair touch-none overflow-hidden rounded-xl border border-border bg-background outline-none select-none focus-visible:ring-2 focus-visible:ring-ring"
        onKeyDown={onKeyDown}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          setPeek(null);
          onPick(secsAt(e));
        }}
        onPointerMove={(e) => {
          if (e.currentTarget.hasPointerCapture(e.pointerId)) onPick(secsAt(e));
          else setPeek(secsAt(e));
        }}
        onPointerLeave={() => setPeek(null)}
      >
        <svg
          viewBox="0 0 1000 100"
          preserveAspectRatio="none"
          className="absolute inset-0 size-full"
          aria-hidden
        >
          <path
            d={series.balance ? balance.area : count.area}
            className="fill-foreground/10"
          />
          {series.balance && series.count && (
            <path
              d={count.line}
              vectorEffect="non-scaling-stroke"
              strokeWidth={1.5}
              className="fill-none stroke-foreground/60"
            />
          )}
          <path
            d={ticks}
            vectorEffect="non-scaling-stroke"
            strokeWidth={1}
            className="fill-none stroke-muted-foreground"
          />
        </svg>
        {shown && (
          <>
            <span
              className="absolute top-3 h-2 rounded-full"
              style={{
                left: pct(shown.created),
                width: `${(share(shown.spent ?? end) - share(shown.created)) * 100}%`,
                background: poolColor(shown.note.pool),
              }}
            />
            <span
              className="absolute inset-y-0 w-0.5 -translate-x-1/2"
              style={{
                left: pct(shown.created),
                background: poolColor(shown.note.pool),
              }}
            />
          </>
        )}
        {peek !== null && (
          <span
            className="absolute inset-y-0 w-px bg-muted-foreground"
            style={{ left: pct(peek) }}
          />
        )}
        <span
          className="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-foreground"
          style={{ left: pct(at) }}
        />
      </div>

      <div className="flex justify-between text-xs text-muted-foreground">
        <span>
          <DateValue secs={start} />
        </span>
        {peek !== null && (
          <span>
            <DateValue secs={peek} />
          </span>
        )}
        <button
          type="button"
          onClick={() => onPick(null)}
          className="transition-colors hover:text-foreground"
        >
          Now
        </button>
      </div>
    </div>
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
      className={`flex items-center gap-2 rounded-full border px-3 py-1 transition-colors ${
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
