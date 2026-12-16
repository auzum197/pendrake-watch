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
import type {
  AddressKind,
  AddressPreview,
  AddressRevision,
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

type Format = AddressRevision | "pq" | "legacy";

const FORMATS: Record<AddressKind, { value: Format; label: string }[]> = {
  unified: [
    { value: "r2", label: "Revision 2" },
    { value: "r0", label: "Revision 0" },
  ],
  transparent: [
    { value: "pq", label: "Post-quantum" },
    { value: "legacy", label: "Legacy" },
  ],
};

const NOTES: Record<Exclude<Format, "legacy">, string> = {
  r2: "Orchard receiver only.",
  r0: "For a sender that cannot read zu1 addresses.",
  pq: "A viewing key cannot make post-quantum addresses. Import one from your spending wallet.",
};

export function NewAddressDialog({
  open,
  initialKind,
  preview,
  onOpenChange,
  onImport,
  onCreate,
}: {
  open: boolean;
  initialKind: AddressKind;
  preview: AddressPreview | null;
  onOpenChange: (open: boolean) => void;
  onImport: () => void;
  onCreate: (spec: NewAddress) => Promise<void>;
}) {
  const labelId = useId();
  const texId = useId();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [picked, setPicked] = useState<Format>(FORMATS[initialKind][0].value);
  const [tex, setTex] = useState(false);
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
    }
  }

  const next = nextAddress();

  function nextAddress(): string | undefined {
    switch (picked) {
      case "pq":
        return undefined;
      case "legacy":
        return tex ? preview?.tex : preview?.transparent;
      default:
        return preview?.[picked];
    }
  }

  async function create() {
    setBusy(true);
    await onCreate({
      kind,
      tex,
      revision: picked === "r0" ? "r0" : "r2",
      label,
    }).finally(() => setBusy(false));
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
              ) : (
                <p key={picked} className="address-new-swap text-balance">
                  {NOTES[picked]}
                </p>
              )}
            </div>
          </div>

          <div className="flex h-9 items-center justify-center">
            {next ? (
              <output
                key={next}
                aria-label="Address preview"
                className="address-new-swap text-base"
              >
                <ShortAddress address={next} />
              </output>
            ) : (
              (picked === "pq" || preview) && (
                <p className="address-new-swap text-sm font-medium">
                  Not supported for this wallet
                </p>
              )
            )}
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {picked === "pq" ? (
            <Button onClick={onImport}>Import</Button>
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
