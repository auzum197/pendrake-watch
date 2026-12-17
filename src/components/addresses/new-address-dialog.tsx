import { type ReactNode, useId, useState } from "react";
import {
  IconChevronRight,
  IconDownload,
  IconHistory,
  IconPlus,
} from "@tabler/icons-react";
import { Segmented } from "@/components/app/segmented/segmented";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog/alert-dialog";
import { Button, keyClass } from "@/components/ui/button/button";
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
import { HelpTip } from "./help-tip";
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

function Choice({
  main = false,
  icon,
  title,
  text,
  onClick,
}: {
  main?: boolean;
  icon: ReactNode;
  title: string;
  text: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`address-choice ${main ? keyClass : ""}`}
    >
      {icon}
      <span className="flex min-w-0 flex-col gap-0.5">
        <span className="text-sm font-semibold">{title}</span>
        <span className="text-xs">{text}</span>
      </span>
      <IconChevronRight aria-hidden className="address-choice-chevron" />
    </button>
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
        <div className="relative flex flex-col gap-6">
          <div className="flex h-7 items-center justify-between">
            <AlertDialogTitle>New address</AlertDialogTitle>
            {gated && (
              <HelpTip label="Why not post-quantum?">
                <p>
                  Watch-only wallets cannot create post-quantum transparent
                  addresses.
                </p>
                <p>
                  You need a spending authority/seed (the mnemonic) to generate
                  one.
                </p>
              </HelpTip>
            )}
          </div>

          <Segmented
            tone="neutral"
            value={kind}
            onChange={pickKind}
            options={KINDS}
          />

          <div className="grid">
            <div
              inert={gated}
              data-out={gated}
              className="address-new-pane address-new-form"
            >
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
                      <Mirage size={40} label="Loading the address" />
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

            {gated && (
              <div className="address-new-pane address-new-choices">
                <Choice
                  main
                  icon={<IconDownload aria-hidden stroke={1.6} />}
                  title="Import post-quantum"
                  text="Made by your spending wallet"
                  onClick={onImport}
                />
                <Choice
                  icon={<IconHistory aria-hidden stroke={1.6} />}
                  title="I understand, use legacy"
                  text="Not post-quantum secure"
                  onClick={() => setAccepted(true)}
                />
                <AlertDialogCancel className="mt-auto">
                  Cancel
                </AlertDialogCancel>
              </div>
            )}
          </div>
        </div>
      </AlertDialogContent>
    </AlertDialog>
  );
}
