import { useId, useState } from "react";
import { IconArrowLeft, IconPlus } from "@tabler/icons-react";
import { Segmented } from "@/components/app/segmented/segmented";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog/alert-dialog";
import { Button } from "@/components/ui/button/button";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { Input } from "@/components/ui/input/input";
import { Label } from "@/components/ui/label/label";
import { Mirage } from "@/components/ui/mirage/mirage";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select/select";
import { useMasked } from "@/lib/discreet";
import { splitAddress } from "@/lib/format";
import type {
  AddressKind,
  AddressPreview,
  AddressRevision,
  NewAddress,
} from "@/lib/ipc";
import { AddressPlate } from "./address-plate";
import { Crossfade } from "./crossfade";
import { KIND_LABEL } from "./address-text";

export function NewAddressButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={onClick}
      className="absolute -top-1.5 right-0"
    >
      <IconPlus />
      New
    </Button>
  );
}

type Format = AddressRevision | "transparent" | "tex";

const KINDS: { value: AddressKind; label: string }[] = [
  { value: "unified", label: KIND_LABEL.unified },
  { value: "transparent", label: KIND_LABEL.transparent },
];

const FORMATS: Record<AddressKind, { value: Format; label: string }[]> = {
  unified: [
    { value: "r2", label: "Revision 2" },
    { value: "r0", label: "Revision 0" },
  ],
  transparent: [
    { value: "transparent", label: "Legacy" },
    { value: "tex", label: "TEX" },
  ],
};

function CautionSign() {
  const fill = useId();
  return (
    <svg
      aria-hidden
      viewBox="0 0 48 48"
      className="size-12 drop-shadow-lg"
      fill="none"
    >
      <defs>
        <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffe14d" />
          <stop offset="1" stopColor="#ffb300" />
        </linearGradient>
      </defs>
      <path
        d="M24 9.5 41.5 39h-35z"
        fill={`url(#${fill})`}
        stroke={`url(#${fill})`}
        strokeWidth="7"
        strokeLinejoin="round"
      />
      <path
        d="M24 18.5v11"
        stroke="#1c1c1e"
        strokeWidth="3.8"
        strokeLinecap="round"
      />
      <circle cx="24" cy="36" r="2.3" fill="#1c1c1e" />
    </svg>
  );
}

function Engraving({ address }: { address: string }) {
  const masked = useMasked();
  const { prefix, head, tail } = splitAddress(address, 8);
  if (masked) return <DiscreetValue kind="address">{address}</DiscreetValue>;
  return (
    <>
      <span className="font-bold">{prefix}</span>
      {head}
      {tail && `…${tail}`}
    </>
  );
}

export function NewAddressDialog({
  open,
  initialKind,
  preview,
  previewing,
  onOpenChange,
  onImport,
  onCreate,
}: {
  open: boolean;
  initialKind: AddressKind;
  preview: AddressPreview | null;
  previewing: boolean;
  onOpenChange: (open: boolean) => void;
  onImport: () => void;
  onCreate: (spec: NewAddress) => Promise<void>;
}) {
  const labelId = useId();
  const formatId = useId();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [format, setFormat] = useState(FORMATS[initialKind][0].value);
  const [accepted, setAccepted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  const gated = kind === "transparent" && !accepted;
  const next = preview?.[format];

  function pickKind(picked: AddressKind) {
    setKind(picked);
    setFormat(FORMATS[picked][0].value);
  }

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      pickKind(initialKind);
      setLabel("");
      setAccepted(false);
    }
  }

  async function create() {
    setBusy(true);
    await onCreate({
      kind,
      tex: format === "tex",
      revision: format === "r0" ? "r0" : "r2",
      label,
    }).finally(() => setBusy(false));
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size="sm"
        className="address-new-dialog max-w-88!"
        onOverlayClick={() => onOpenChange(false)}
      >
        <span aria-hidden className="address-surface-texture" />
        <div inert={gated} className="relative flex flex-col gap-6">
          <AlertDialogTitle className="text-center">
            New address
          </AlertDialogTitle>

          <Segmented
            tone="neutral"
            value={kind}
            onChange={pickKind}
            options={KINDS}
          />

          <AddressPlate blank={!next}>
            <output aria-label="Address preview">
              <Crossfade
                id={next ?? (previewing ? "loading" : "blank")}
                late={!next && previewing}
              >
                {next ? (
                  <span className="font-mono text-base">
                    <Engraving address={next} />
                  </span>
                ) : previewing ? (
                  <Mirage
                    size={40}
                    label="Loading the address"
                    className="text-(--plate-ink)"
                  />
                ) : (
                  preview && "Not supported for this wallet"
                )}
              </Crossfade>
            </output>
          </AddressPlate>

          <div className="flex h-9 items-center justify-between">
            <Label htmlFor={formatId}>Format</Label>
            <Select
              value={format}
              onValueChange={(picked: Format) => setFormat(picked)}
            >
              <SelectTrigger
                id={formatId}
                className="border-0 bg-transparent! pr-0 shadow-none"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper" align="end" className="z-80">
                {FORMATS[kind].map((f) => (
                  <SelectItem key={f.value} value={f.value}>
                    {f.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor={labelId}>Label</Label>
            <Input
              id={labelId}
              value={label}
              autoFocus
              className="address-new-field"
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>

          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <Button
              disabled={busy || (preview !== null && !next)}
              onClick={() => void create()}
            >
              Create
            </Button>
          </AlertDialogFooter>
        </div>

        {kind === "transparent" && (
          <section
            inert={!gated}
            aria-labelledby={`${labelId}-notice`}
            className="address-new-cover"
          >
            <span aria-hidden className="address-surface-texture" />
            <button
              type="button"
              aria-label="Back to shielded"
              onClick={() => pickKind("unified")}
              className="relative -m-2 flex size-8 items-center justify-center rounded-full opacity-60 transition duration-150 ease-out hover:bg-white/5 hover:opacity-100 active:scale-95"
            >
              <IconArrowLeft className="size-4" />
            </button>
            <div className="relative flex flex-1 flex-col items-center justify-center text-center">
              <CautionSign />
              <h3
                id={`${labelId}-notice`}
                className="mt-5 font-heading text-base font-semibold"
              >
                No post-quantum addresses here
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-balance text-muted-foreground">
                This wallet can't make them. Import one instead.
              </p>
            </div>
            <div className="relative flex flex-col gap-2">
              <Button onClick={onImport}>Import</Button>
              <Button variant="ghost" onClick={() => setAccepted(true)}>
                I understand, use legacy
              </Button>
            </div>
          </section>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
