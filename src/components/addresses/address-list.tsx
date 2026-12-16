import { TxPools } from "@/components/app/tx-list/tx-pools";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import type { AddressKind, WalletAddress } from "@/lib/ipc";
import { AddressCell, ReceivedDate } from "./address-text";
import { CautionMark, LEGACY_MESSAGE, SaplingMark } from "./caution-mark";

export function AddressList({
  kind,
  addresses,
  chainTip,
  selected,
  onSelect,
  onAnchor,
}: {
  kind: AddressKind;
  addresses: WalletAddress[];
  chainTip: number;
  selected: string | null;
  onSelect: (address: WalletAddress) => void;
  onAnchor: (row: HTMLElement | null) => void;
}) {
  const masked = useMasked();
  const unified = kind === "unified";
  const template = unified
    ? "grid-cols-(--address-cols-unified)"
    : "grid-cols-(--address-cols-transparent)";
  const cols = `grid ${template} items-center gap-6 px-2`;

  return (
    <div className="text-sm">
      <div className={`${cols} pb-3 text-xs text-muted-foreground`}>
        <span>#</span>
        <span>Address</span>
        {unified && <span>Receivers</span>}
        <span>Payments</span>
        <span className="text-right">First received</span>
      </div>
      <ul className="border-t border-border">
        {addresses.map((entry, i) => (
          <li
            key={entry.id}
            data-on={selected === entry.id}
            data-masked={masked}
            data-caution={
              (!unified && !entry.postQuantum) ||
              (!masked && entry.receivers.some((r) => r.closesAt !== undefined))
            }
            className={`address-row ${cols} h-12 border-b border-border`}
          >
            <button
              type="button"
              aria-label={`Address ${i + 1}`}
              aria-pressed={selected === entry.id}
              ref={selected === entry.id ? onAnchor : undefined}
              onClick={() => onSelect(entry)}
            />
            <span className="font-mono tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <span
              data-panel-anchor={unified ? undefined : ""}
              className="flex min-w-0 items-center gap-1.5 justify-self-start"
            >
              <AddressCell
                address={entry.address}
                label={entry.label ?? undefined}
              />
              {!unified && !entry.postQuantum && (
                <CautionMark
                  message={LEGACY_MESSAGE}
                  onClick={() => onSelect(entry)}
                />
              )}
            </span>
            {unified && (
              <span
                data-panel-anchor=""
                className="flex items-center gap-1.5 justify-self-start"
              >
                <TxPools pools={entry.receivers.map((r) => r.pool)} />
                {!masked &&
                  entry.receivers.map(
                    ({ pool, closesAt }) =>
                      closesAt !== undefined && (
                        <SaplingMark
                          key={pool}
                          closesAt={closesAt}
                          chainTip={chainTip}
                          onClick={() => onSelect(entry)}
                        />
                      ),
                  )}
              </span>
            )}
            <span
              data-panel-anchor=""
              aria-label={`${entry.txids.length} payments`}
              className="font-mono tabular-nums"
            >
              {entry.txids.length > 0 && (
                <DiscreetValue kind="block">
                  {String(entry.txids.length)}
                </DiscreetValue>
              )}
            </span>
            <span className="whitespace-nowrap text-right text-muted-foreground">
              {entry.firstReceived !== null && (
                <ReceivedDate time={entry.firstReceived} />
              )}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
