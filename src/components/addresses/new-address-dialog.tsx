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
import type { AddressKind, NewAddress } from "@/lib/ipc";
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

const KINDS: { value: AddressKind; label: string }[] = [
  { value: "unified", label: KIND_LABEL.unified },
  { value: "transparent", label: KIND_LABEL.transparent },
];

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

export function NewAddressDialog({
  open,
  initialKind,
  onOpenChange,
  onCreate,
}: {
  open: boolean;
  initialKind: AddressKind;
  onOpenChange: (open: boolean) => void;
  onCreate: (spec: NewAddress) => Promise<void>;
}) {
  const labelId = useId();
  const texId = useId();
  const orchardId = useId();
  const saplingId = useId();
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [tex, setTex] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const gated = kind === "transparent" && !accepted;
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setKind(initialKind);
      setLabel("");
      setAccepted(false);
    }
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

        <div inert={gated} className="flex flex-col gap-6">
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

          <Segmented
            tone="neutral"
            value={kind}
            onChange={setKind}
            options={KINDS}
          />

          <div className="flex h-16 flex-col gap-4">
            {kind === "unified" ? (
              <>
                <div className="flex h-6 items-center justify-between">
                  <Label
                    htmlFor={orchardId}
                    className="text-pool-orchard opacity-50"
                  >
                    Orchard
                  </Label>
                  <Switch id={orchardId} checked disabled />
                </div>
                <div className="flex h-6 items-center justify-between">
                  <Label
                    htmlFor={saplingId}
                    className="text-pool-sapling opacity-50"
                  >
                    Sapling
                  </Label>
                  <Switch id={saplingId} checked={false} disabled />
                </div>
              </>
            ) : (
              <div className="flex h-6 items-center justify-between">
                <Label htmlFor={texId}>TEX</Label>
                <Switch id={texId} checked={tex} onCheckedChange={setTex} />
              </div>
            )}
          </div>
        </div>

        <AlertDialogFooter inert={gated}>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onCreate({ kind, tex, label }).finally(() => setBusy(false));
            }}
          >
            Create
          </Button>
        </AlertDialogFooter>

        {kind === "transparent" && (
          <section inert={!gated} className="address-new-cover">
            <div className="flex flex-1 flex-col items-center justify-center text-center">
              <CautionSign />
              <h3 className="mt-4 font-heading text-base font-semibold">
                Transparent addresses are unsafe
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-balance text-muted-foreground">
                Legacy t‑addresses are not post‑quantum secure. We recommend
                that you generate post‑quantum addresses (Bonsai) from a
                spending wallet.
              </p>
            </div>
            <AlertDialogFooter>
              <Button variant="outline" onClick={() => setKind("unified")}>
                Use shielded
              </Button>
              <Button onClick={() => setAccepted(true)}>I understand</Button>
            </AlertDialogFooter>
          </section>
        )}
      </AlertDialogContent>
    </AlertDialog>
  );
}
