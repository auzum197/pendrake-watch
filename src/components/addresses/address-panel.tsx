import { useEffect, useState } from "react";
import {
  IconArrowDownLeft,
  IconChevronRight,
  IconEyeOff,
  IconPencil,
  IconQrcode,
  IconX,
} from "@tabler/icons-react";
import { InlineName } from "@/components/app/inline-name/inline-name";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useMasked } from "@/lib/discreet";
import type { Pool, WalletAddress } from "@/lib/ipc";
import {
  CopyAddress,
  FullAddress,
  KIND_LABEL,
  POOL_LABEL,
  ReceivedDate,
} from "./address-text";
import { PearlQr, warmPearlQr } from "./pearl-qr";
import { PointerSurface } from "./pointer-surface";
import { CautionGlyph, LEGACY_MESSAGE, SaplingMark } from "./caution-mark";

const QR_SIZE = 278;

const POOL_TEXT: Record<Pool, string> = {
  orchard: "text-pool-orchard",
  sapling: "text-pool-sapling",
  ironwood: "text-pool-ironwood",
  transparent: "text-pool-transparent",
  pqTransparent: "text-pool-pq-transparent",
};

function AddressLabel({
  label,
  onLabel,
}: {
  label: string;
  onLabel: (label: string) => void;
}) {
  const masked = useMasked();
  const [editing, setEditing] = useState(false);

  if (masked) {
    return label ? (
      <DiscreetValue kind="label" className="font-medium">
        {label}
      </DiscreetValue>
    ) : null;
  }
  if (editing) {
    return (
      <InlineName
        value={label}
        placeholder="Label"
        ariaLabel="Address label"
        className="address-label address-label-input"
        onCommit={(next) => {
          setEditing(false);
          onLabel(next.trim());
        }}
        onCancel={() => setEditing(false)}
      />
    );
  }
  return (
    <button
      type="button"
      title={label ? "Rename" : undefined}
      onClick={() => setEditing(true)}
      className="address-label address-label-btn group/label"
    >
      <span className={`truncate ${label ? "" : "opacity-50"}`}>
        {label || "Add label"}
      </span>
      <IconPencil className="size-3.5 shrink-0 opacity-0 transition-opacity group-hover/label:opacity-60 group-focus-visible/label:opacity-60" />
    </button>
  );
}

function QrWell({
  address,
  masked,
  open,
  onToggle,
}: {
  address: string;
  masked: boolean;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="address-well-frame">
      <button
        type="button"
        aria-label={open ? "Hide QR code" : "Show QR code"}
        aria-pressed={open}
        onClick={onToggle}
        className="address-well flex aspect-square w-full items-center justify-center overflow-hidden rounded-2xl cursor-pointer"
      >
        {open ? (
          <PearlQr address={address} size={QR_SIZE} />
        ) : masked ? (
          <IconEyeOff className="size-10" stroke={1.5} />
        ) : (
          <IconQrcode className="size-10" stroke={1.5} />
        )}
      </button>
    </div>
  );
}

function AddressFacts({
  address,
  chainTip,
  onPayments,
  onSign,
}: {
  address: WalletAddress;
  chainTip: number;
  onPayments: () => void;
  onSign: () => void;
}) {
  return (
    <div className="-mb-2.5 flex flex-col">
      <ul className="address-groove py-1">
        {address.receivers.map((receiver) => (
          <li
            key={receiver.pool}
            className="flex items-center justify-between py-1.5"
          >
            <span className="flex items-center gap-1.5">
              <span
                className={`${POOL_TEXT[receiver.pool]} ${receiver.received === 0 ? "opacity-40" : ""}`}
              >
                {POOL_LABEL[receiver.pool]}
              </span>
              {receiver.closesAt !== undefined && (
                <SaplingMark closesAt={receiver.closesAt} chainTip={chainTip} />
              )}
            </span>
            {receiver.received > 0 && (
              <span
                aria-label={`Received ${receiver.received} times`}
                className="flex items-center gap-1 font-mono tabular-nums"
              >
                <IconArrowDownLeft
                  aria-hidden
                  className="size-3.5 opacity-60"
                />
                <DiscreetValue kind="block">
                  {String(receiver.received)}
                </DiscreetValue>
              </span>
            )}
          </li>
        ))}
      </ul>
      <button
        type="button"
        disabled={address.txids.length === 0}
        onClick={onPayments}
        className="address-groove address-payments flex items-center justify-between py-2.5 enabled:cursor-pointer disabled:opacity-40"
      >
        Received payments
        <IconChevronRight aria-hidden className="size-4" />
      </button>
      {address.receivers.some((r) => r.pool === "orchard") && (
        <button
          type="button"
          onClick={onSign}
          className="address-groove address-payments flex items-center justify-between py-2.5 enabled:cursor-pointer"
        >
          Sign message
          <IconChevronRight aria-hidden className="size-4" />
        </button>
      )}
      {address.firstReceived !== null && (
        <div className="address-groove flex justify-between gap-4 py-2.5">
          <span className="opacity-60">First received</span>
          <ReceivedDate time={address.firstReceived} />
        </div>
      )}
    </div>
  );
}

export function AddressPanel({
  address,
  chainTip,
  anchor,
  onLabel,
  onPayments,
  onSign,
  onClose,
}: {
  address: WalletAddress | null;
  chainTip: number;
  anchor: HTMLElement | null;
  onLabel?: (label: string) => void;
  onPayments: () => void;
  onSign: () => void;
  onClose: () => void;
}) {
  const [shown, setShown] = useState(address);
  const [qrFor, setQrFor] = useState<string | null>(null);
  const masked = useMasked();
  const open = address !== null;

  if (address && address !== shown) setShown(address);
  if (!open && qrFor !== null) setQrFor(null);

  const qrOpen = shown !== null && qrFor === shown.address;
  useEffect(() => {
    void warmPearlQr(QR_SIZE);
  }, []);

  return (
    <PointerSurface
      open={open}
      anchor={anchor}
      label="Address details"
      layoutKey={`${shown?.address}:${qrOpen}`}
      onClose={onClose}
    >
      {shown && (
        <div className="relative flex max-h-(--address-panel-max) flex-col gap-4 overflow-x-hidden overflow-y-auto p-5 text-sm">
          <header className="flex items-center justify-between">
            <h2 className="font-heading text-base font-semibold">
              {shown.tex ? "TEX" : KIND_LABEL[shown.kind]} address
            </h2>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="flex size-7 cursor-pointer items-center justify-center rounded-full opacity-60 transition duration-150 ease-out hover:bg-white/5 hover:opacity-100 active:scale-95"
            >
              <IconX className="size-4" />
            </button>
          </header>

          <QrWell
            address={shown.address}
            masked={masked}
            open={qrOpen}
            onToggle={() => setQrFor(qrOpen ? null : shown.address)}
          />

          <div className="flex flex-col gap-1.5">
            {onLabel && (
              <AddressLabel
                key={shown.id}
                label={shown.label ?? ""}
                onLabel={onLabel}
              />
            )}
            <FullAddress
              address={shown.address}
              className="text-xs leading-relaxed opacity-70"
            />
          </div>
          <CopyAddress address={shown.address} className="address-key" />
          {shown.kind === "transparent" && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <CautionGlyph />
              {LEGACY_MESSAGE}
            </p>
          )}

          <AddressFacts
            address={shown}
            chainTip={chainTip}
            onPayments={onPayments}
            onSign={onSign}
          />
        </div>
      )}
    </PointerSurface>
  );
}
