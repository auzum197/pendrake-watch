import { type ReactNode, useEffect, useMemo, useState } from "react";
import { Segmented } from "@/components/app/segmented/segmented";
import { ZecSign } from "@/components/app/tx-detail/zec-value";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { onWalletSwitchStart } from "@/hooks/use-wallet-data";
import { formatZec } from "@/lib/format";
import type { WalletNote } from "@/lib/ipc";
import {
  anchorsOf,
  blockNear,
  groupTimed,
  hasValue,
  heldAt,
  moments,
  sortTimed,
  sumHeld,
  timedNotes,
  type TimelineGroup,
  type TimelineSort,
} from "@/lib/note-timeline";
import { TimelineDate, TimelineList } from "./timeline-list";
import { type Series, TimelineStrip } from "./timeline-strip";

const GROUPS: { value: TimelineGroup; label: string }[] = [
  { value: "none", label: "None" },
  { value: "pool", label: "Pool" },
  { value: "kind", label: "Kind" },
];

type View = {
  at: number | null;
  pinned: string | null;
  sort: TimelineSort;
  down: boolean;
  group: TimelineGroup;
  series: Series;
  zeros: boolean;
};

const FRESH: View = {
  at: null,
  pinned: null,
  sort: "amount",
  down: true,
  group: "none",
  series: { balance: true, count: false },
  zeros: false,
};

const saved = { view: FRESH };

function keep(view: View): View {
  saved.view = view;
  return view;
}

export function NotesTimeline({
  notes,
  tip,
}: {
  notes: WalletNote[];
  tip?: number;
}) {
  const [view, setView] = useState(saved.view);
  const [hovered, setHovered] = useState<string | null>(null);
  const [now] = useState(() => Date.now() / 1000);

  function change(part: Partial<View>) {
    setView(keep({ ...view, ...part }));
  }

  useEffect(() => onWalletSwitchStart(() => setView(keep(FRESH))), []);

  const every = useMemo(() => timedNotes(notes), [notes]);
  const timed = useMemo(
    () => (view.zeros ? every : every.filter(hasValue)),
    [every, view.zeros],
  );
  const history = useMemo(() => moments(timed), [timed]);
  const anchors = useMemo(
    () => anchorsOf(notes, tip ? { time: now, height: tip } : undefined),
    [notes, tip, now],
  );

  const at = view.at ?? Number.POSITIVE_INFINITY;
  const held = useMemo(() => heldAt(timed, at), [timed, at]);
  const groups = useMemo(
    () => groupTimed(sortTimed(held, view.sort, view.down, now), view.group),
    [held, view.sort, view.down, view.group, now],
  );
  const zeros = every.length - every.filter(hasValue).length;
  const block = blockNear(anchors, view.at ?? now);

  if (every.length === 0) {
    return <p className="text-sm text-muted-foreground">No notes yet.</p>;
  }

  return (
    <div className="flex flex-1 flex-col gap-5">
      <header className="flex items-end gap-6">
        <dl className="notes-facts">
          <Fact label="Held on">
            <TimelineDate time={view.at ?? now} />
          </Fact>
          <Fact label="Block">
            {block && (
              <DiscreetValue kind="block">
                {`${block.exact ? "" : "~"}${block.height.toLocaleString()}`}
              </DiscreetValue>
            )}
          </Fact>
          <Fact label="Balance">
            <DiscreetValue kind="zec">{formatZec(sumHeld(held))}</DiscreetValue>
            <ZecSign />
          </Fact>
          <Fact label="Notes">{held.length}</Fact>
        </dl>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="text-xs text-muted-foreground">Group</span>
          <div className="w-64">
            <Segmented
              value={view.group}
              onChange={(group) => change({ group })}
              options={GROUPS}
              tone="neutral"
            />
          </div>
        </div>
      </header>

      <TimelineList
        groups={groups}
        sort={view.sort}
        down={view.down}
        pinned={view.pinned}
        now={now}
        onSort={(key) =>
          change(
            key === view.sort
              ? { down: !view.down }
              : { sort: key, down: true },
          )
        }
        onHover={setHovered}
        onPin={(id) => change({ pinned: id === view.pinned ? null : id })}
      />

      <TimelineStrip
        history={history}
        anchors={anchors}
        now={now}
        at={view.at}
        shown={timed.find((n) => n.id === (hovered ?? view.pinned))}
        series={view.series}
        onSeries={(series) => change({ series })}
        onMove={(next) => change({ at: next })}
      >
        {zeros > 0 && (
          <button
            type="button"
            aria-pressed={view.zeros}
            onClick={() => change({ zeros: !view.zeros })}
            className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
          >
            {view.zeros ? "Hide" : "Show"} {zeros} zero-value{" "}
            {zeros === 1 ? "note" : "notes"}
          </button>
        )}
      </TimelineStrip>
    </div>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="h-6 font-heading text-lg leading-6 font-semibold whitespace-nowrap tabular-nums">
        {children}
      </dd>
    </div>
  );
}
