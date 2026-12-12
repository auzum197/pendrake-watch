import { useId, useRef, useState } from "react";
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
import { animationsEnabled } from "@/lib/motion";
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

const SHAKE = [0, -4, 4, -3, 2, 0].map((x) => ({
  transform: `translateX(${x}px)`,
}));
const FLASH = [
  { backgroundColor: "var(--destructive)", offset: 0.15 },
  { backgroundColor: "var(--destructive)", offset: 0.5 },
];

function refuse(holder: HTMLElement | null) {
  if (!holder) return;
  if (animationsEnabled()) {
    holder.animate(SHAKE, { duration: 320, easing: "ease-out" });
  }
  holder.querySelector("button")?.animate(FLASH, { duration: 420 });
}

function SwitchRow({
  name,
  className,
  checked,
  locked,
  onChange,
}: {
  name: string;
  className?: string;
  checked: boolean;
  locked?: boolean;
  onChange: (on: boolean) => void;
}) {
  const id = useId();
  const holder = useRef<HTMLSpanElement>(null);
  return (
    <div className="flex h-6 items-center justify-between">
      <Label htmlFor={id} className={className}>
        {name}
      </Label>
      <span ref={holder} className="flex">
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={(on) => {
            if (locked && !on) refuse(holder.current);
            else onChange(on);
          }}
        />
      </span>
    </div>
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
  const [label, setLabel] = useState("");
  const [kind, setKind] = useState(initialKind);
  const [orchard, setOrchard] = useState(true);
  const [sapling, setSapling] = useState(false);
  const [tex, setTex] = useState(false);
  const [busy, setBusy] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);

  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setKind(initialKind);
      setLabel("");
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

          <Segmented
            tone="neutral"
            value={kind}
            onChange={setKind}
            options={KINDS}
          />

          <div className="flex h-16 flex-col gap-4">
            {kind === "unified" ? (
              <>
                <SwitchRow
                  name="Orchard"
                  className="text-pool-orchard"
                  checked={orchard}
                  locked={!sapling}
                  onChange={setOrchard}
                />
                <SwitchRow
                  name="Sapling"
                  className="text-pool-sapling"
                  checked={sapling}
                  locked={!orchard}
                  onChange={setSapling}
                />
              </>
            ) : (
              <SwitchRow name="TEX" checked={tex} onChange={setTex} />
            )}
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onCreate({ kind, orchard, sapling, tex, label });
              } finally {
                setBusy(false);
              }
            }}
          >
            Create
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
