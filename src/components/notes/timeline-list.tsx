import {
  type RefObject,
  type UIEvent,
  useEffect,
  useRef,
  useState,
} from "react";
import { Link } from "@tanstack/react-router";
import { IconArrowUpRight } from "@tabler/icons-react";
import { ZecValue } from "@/components/app/tx-detail/zec-value";
import { TxPools } from "@/components/app/tx-list/tx-pools";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import {
  formatLifetime,
  lifetime,
  type NoteGroup,
  sumHeld,
  type TimedNote,
  type TimelineSort,
} from "@/lib/note-timeline";
import "./notes.css";

const ROW = 36;
const OVERSCAN = 8;

const COLUMNS: { label: string; sort?: TimelineSort }[] = [
  { label: "Amount", sort: "amount" },
  { label: "Pool" },
  { label: "Kind" },
  { label: "Created", sort: "created" },
  { label: "Lifetime", sort: "lifetime" },
  { label: "Spent", sort: "spent" },
];

type Line =
  | { key: string; head: NoteGroup }
  | { key: string; head?: undefined; timed: TimedNote };

function linesOf(groups: NoteGroup[]): Line[] {
  return groups.flatMap((g): Line[] => [
    ...(g.title ? [{ key: g.title, head: g }] : []),
    ...g.notes.map((timed) => ({ key: timed.id, timed })),
  ]);
}

export function TimelineDate({ time }: { time: number }) {
  return (
    <DiscreetValue kind="date">
      {new Date(time * 1000).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}
    </DiscreetValue>
  );
}

function useRowWindow(
  scroller: RefObject<HTMLDivElement | null>,
  count: number,
) {
  const [top, setTop] = useState(0);
  const [height, setHeight] = useState(0);

  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const observer = new ResizeObserver(() => setHeight(el.clientHeight));
    observer.observe(el);
    return () => observer.disconnect();
  }, [scroller]);

  const shown = Math.ceil(height / ROW) + 1;
  const start = Math.min(top, Math.max(0, count - shown));
  return {
    first: Math.max(0, start - OVERSCAN),
    end: Math.min(count, start + shown + OVERSCAN),
    onScroll: (e: UIEvent<HTMLDivElement>) =>
      setTop(Math.floor(e.currentTarget.scrollTop / ROW)),
  };
}

export function TimelineList({
  groups,
  sort,
  down,
  pinned,
  now,
  onSort,
  onHover,
  onPin,
}: {
  groups: NoteGroup[];
  sort: TimelineSort;
  down: boolean;
  pinned: string | null;
  now: number;
  onSort: (key: TimelineSort) => void;
  onHover: (id: string | null) => void;
  onPin: (id: string) => void;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const lines = linesOf(groups);
  const rows = useRowWindow(scroller, lines.length);

  return (
    <div className="flex min-h-56 flex-1 basis-0 flex-col gap-2">
      <div className="notes-timeline-row notes-timeline-head text-xs text-muted-foreground">
        <span />
        {COLUMNS.map((c) => (
          <span key={c.label}>
            {c.sort ? (
              <button
                type="button"
                aria-pressed={c.sort === sort}
                onClick={() => c.sort && onSort(c.sort)}
                className={`flex items-center gap-1 transition-colors duration-150 hover:text-foreground ${
                  c.sort === sort ? "text-foreground" : ""
                }`}
              >
                {c.label}
                <span
                  aria-hidden
                  className={c.sort === sort ? "" : "invisible"}
                >
                  {down ? "↓" : "↑"}
                </span>
              </button>
            ) : (
              c.label
            )}
          </span>
        ))}
        <span />
      </div>
      <div
        ref={scroller}
        className="relative min-h-0 flex-1 overflow-y-scroll"
        onPointerLeave={() => onHover(null)}
        onScroll={rows.onScroll}
      >
        <div className="relative" style={{ height: lines.length * ROW }}>
          {lines.slice(rows.first, rows.end).map((line, i) => {
            return (
              <div
                key={line.key}
                className="absolute inset-x-0 top-0"
                style={{
                  height: ROW,
                  transform: `translateY(${(rows.first + i) * ROW}px)`,
                }}
              >
                {line.head ? (
                  <GroupHead group={line.head} />
                ) : (
                  <NoteLine
                    timed={line.timed}
                    now={now}
                    pinned={line.timed.id === pinned}
                    onHover={onHover}
                    onPin={onPin}
                  />
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function GroupHead({ group }: { group: NoteGroup }) {
  const count = group.notes.length;
  return (
    <h3 className="flex h-full items-end gap-3 px-2 pb-1.5 text-xs leading-4 text-muted-foreground">
      <span className="font-medium text-foreground">
        {group.pool ? <TxPools pools={[group.pool]} /> : group.title}
      </span>
      <span>
        {count} {count === 1 ? "note" : "notes"}
      </span>
      <ZecValue zat={sumHeld(group.notes)} />
    </h3>
  );
}

function NoteLine({
  timed,
  now,
  pinned,
  onHover,
  onPin,
}: {
  timed: TimedNote;
  now: number;
  pinned: boolean;
  onHover: (id: string | null) => void;
  onPin: (id: string) => void;
}) {
  const masked = useMasked();
  const { note } = timed;
  return (
    <div
      onPointerEnter={() => onHover(timed.id)}
      className={`notes-timeline-row relative h-full rounded-md text-xs text-muted-foreground transition-colors duration-150 hover:bg-muted ${
        pinned ? "bg-muted" : ""
      }`}
    >
      <button
        type="button"
        aria-pressed={pinned}
        aria-label="Keep this note marked on the timeline"
        onClick={() => onPin(timed.id)}
        className="absolute inset-0 rounded-md"
      />
      <span
        className="h-4 rounded-full"
        style={{
          background: masked
            ? "var(--muted-foreground)"
            : `var(--pool-${note.pool})`,
          opacity: note.change ? 0.45 : 1,
        }}
      />
      <span className={`text-sm ${note.change ? "" : "text-foreground"}`}>
        <ZecValue zat={timed.zat} />
      </span>
      <span>
        <TxPools pools={[note.pool]} />
      </span>
      <span>{note.change ? "Change" : "Received"}</span>
      <span>
        <TimelineDate time={timed.born} />
      </span>
      <span className="tabular-nums">
        <DiscreetValue kind="date">
          {formatLifetime(lifetime(timed, now))}
        </DiscreetValue>
      </span>
      <span>
        {timed.died !== null ? (
          <TimelineDate time={timed.died} />
        ) : note.status === "spent" ? (
          "Spend pending"
        ) : (
          "Unspent"
        )}
      </span>
      <Link
        to="/tx/$txid"
        params={{ txid: note.txid }}
        aria-label="Open the transaction that created this note"
        title="Open the transaction that created this note"
        className="relative grid size-7 place-items-center rounded-md transition-colors duration-150 hover:bg-foreground/10 hover:text-foreground"
      >
        <IconArrowUpRight className="size-4" />
      </Link>
    </div>
  );
}
