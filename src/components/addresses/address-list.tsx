import { TxPools } from "@/components/app/tx-list/tx-pools";
import { useMasked } from "@/lib/discreet";
import type { AddressKind, WalletAddress } from "@/lib/ipc";
import { AddressCell, ReceivedDate } from "./address-text";

export function AddressList({
  kind,
  addresses,
  selected,
  onSelect,
}: {
  kind: AddressKind;
  addresses: WalletAddress[];
  selected: string | null;
  onSelect: (address: WalletAddress, row: HTMLElement) => void;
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
        <span className="text-right">First received</span>
      </div>
      <ul className="border-t border-border">
        {addresses.map((entry, i) => (
          <li
            key={entry.id}
            data-on={selected === entry.id}
            data-address-id={entry.id}
            data-masked={masked}
            className={`address-row ${cols} h-12 border-b border-border`}
          >
            <button
              type="button"
              aria-label={`Address ${i + 1}`}
              aria-pressed={selected === entry.id}
              onClick={(e) => onSelect(entry, e.currentTarget)}
            />
            <span className="font-mono tabular-nums text-muted-foreground">
              {i + 1}
            </span>
            <span
              data-panel-anchor={unified ? undefined : ""}
              className="flex min-w-0 justify-self-start"
            >
              <AddressCell
                address={entry.address}
                label={entry.label ?? undefined}
              />
            </span>
            {unified && (
              <span data-panel-anchor="" className="justify-self-start">
                <TxPools pools={entry.receivers.map((r) => r.pool)} />
              </span>
            )}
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
