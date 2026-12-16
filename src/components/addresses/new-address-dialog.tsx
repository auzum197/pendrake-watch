import { useId, useState } from "react";
import { IconPlus } from "@tabler/icons-react";
import { Segmented } from "@/components/app/segmented/segmented";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog/alert-dialog";
import { Button } from "@/components/ui/button/button";
import { Input } from "@/components/ui/input/input";
import { Label } from "@/components/ui/label/label";
import { Switch } from "@/components/ui/switch/switch";
import { formatBlock } from "@/lib/format";
import type {
  AddressFormat,
  AddressKind,
  AddressPreview,
  NewAddress,
} from "@/lib/ipc";
import { KIND_LABEL, ShortAddress } from "./address-text";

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

const KINDS: { value: AddressKind; label: string }[] = [
  { value: "unified", label: KIND_LABEL.unified },
  { value: "transparent", label: KIND_LABEL.transparent },
];

const FORMATS: Record<AddressKind, { value: AddressFormat; label: string }[]> =
  {
    unified: [
      { value: "r2", label: "Revision 2" },
      { value: "r0", label: "Revision 0" },
    ],
    transparent: [
      { value: "pq", label: "Post-quantum" },
      { value: "legacy", label: "Legacy" },
    ],
  };

function noteFor(format: AddressFormat, needsKey: boolean): string {
  if (needsKey)
    return "Paste the post-quantum viewing key that your spending wallet exports.";
  switch (format) {
    case "r0":
      return "For a sender that cannot read zu1 addresses.";
    case "pq":
      return "This wallet has one. Payments to it are publicly linked.";
    default:
      return "Orchard receiver only.";
  }
}

export function NewAddressDialog({
  open,
  initialKind,
  preview,
  onOpenChange,
  onImportKey,
  onCreate,
}: {
  open: boolean;
  initialKind: AddressKind;
  preview: AddressPreview | null;
  onOpenChange: (open: boolean) => void;
  onImportKey: (viewingKey: string) => Promise<void>;
  onCreate: (spec: NewAddress) => Promise<void>;
}) {
  const labelId = useId();
  const texId = useId();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [picked, setPicked] = useState<AddressFormat>(
    FORMATS[initialKind][0].value,
  );
  const [tex, setTex] = useState(false);
  const [pqKey, setPqKey] = useState("");
  const [keyError, setKeyError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  function pickKind(next: AddressKind) {
    setKind(next);
    setPicked(FORMATS[next][0].value);
  }

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      pickKind(initialKind);
      setLabel("");
      setTex(false);
      setPqKey("");
      setKeyError(null);
    }
  }

  const format = picked === "legacy" && tex ? "tex" : picked;
  const needsKey = format === "pq" && preview?.needsPqKey === true;
  const next = preview?.[format];

  async function importKey() {
    setBusy(true);
    setKeyError(null);
    try {
      await onImportKey(pqKey);
    } catch (e) {
      setKeyError(String(e));
    } finally {
      setBusy(false);
    }
  }

  async function create() {
    setBusy(true);
    await onCreate({ format, label }).finally(() => setBusy(false));
  }

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size="sm"
        className="address-new-dialog"
        onOverlayClick={() => onOpenChange(false)}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>New address</AlertDialogTitle>
        </AlertDialogHeader>

        <div className="flex flex-col gap-6">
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

          <div className="flex flex-col gap-3">
            <Segmented
              tone="neutral"
              value={kind}
              onChange={pickKind}
              options={KINDS}
            />
            <Segmented
              key={kind}
              tone="neutral"
              value={picked}
              onChange={setPicked}
              options={FORMATS[kind]}
            />
            <div className="flex h-8 items-center justify-center text-center text-xs text-muted-foreground">
              {picked === "legacy" ? (
                <div className="address-new-swap flex w-full items-center justify-between">
                  <Label htmlFor={texId}>TEX</Label>
                  <Switch id={texId} checked={tex} onCheckedChange={setTex} />
                </div>
              ) : needsKey && keyError ? (
                <p role="alert" className="line-clamp-2 text-destructive">
                  {keyError}
                </p>
              ) : (
                <p
                  key={`${format}-${needsKey}`}
                  className="address-new-swap text-balance"
                >
                  {noteFor(format, needsKey)}
                </p>
              )}
            </div>
          </div>

          <div className="flex h-9 items-center justify-center">
            {needsKey ? (
              <Input
                value={pqKey}
                aria-label="Post-quantum viewing key"
                aria-invalid={keyError !== null}
                placeholder="uvi1…"
                spellCheck={false}
                autoComplete="off"
                className="address-new-field font-mono"
                onChange={(e) => {
                  setPqKey(e.target.value);
                  setKeyError(null);
                }}
              />
            ) : next ? (
              <output
                key={next}
                aria-label="Address preview"
                className="address-new-swap text-base"
              >
                <ShortAddress address={next} />
              </output>
            ) : (
              preview && (
                <p className="text-sm text-muted-foreground">
                  {format === "pq" && preview.pqFrom !== undefined
                    ? `Available from block ${formatBlock(preview.pqFrom)}`
                    : "Not available for this wallet"}
                </p>
              )
            )}
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {needsKey ? (
            <Button
              disabled={busy || pqKey.trim() === ""}
              onClick={() => void importKey()}
            >
              Add key
            </Button>
          ) : (
            <Button
              disabled={busy || (preview !== null && !next)}
              onClick={() => void create()}
            >
              Create
            </Button>
          )}
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
