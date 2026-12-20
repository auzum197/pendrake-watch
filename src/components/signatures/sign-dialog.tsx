import { useState } from "react";
import { IconLoader2 } from "@tabler/icons-react";
import { ShortAddress } from "@/components/addresses/address-text";
import { appToast } from "@/components/app/app-toast/app-toast";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog/alert-dialog";
import { Button } from "@/components/ui/button/button";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select/select";
import { Textarea } from "@/components/ui/textarea/textarea";
import { signMessage, type SignedMessage, type WalletAddress } from "@/lib/ipc";
import { CopySignature, SignatureText, Swap } from "./signature-parts";

function SignForm({
  addresses,
  initial,
  onSigned,
}: {
  addresses: WalletAddress[];
  initial: string | undefined;
  onSigned: (made: SignedMessage) => void;
}) {
  const [addressId, setAddressId] = useState(initial ?? addresses[0]?.id ?? "");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<SignedMessage | null>(null);
  const ready = addressId !== "" && message !== "" && !busy;

  async function sign() {
    setBusy(true);
    try {
      const signed = await signMessage(addressId, message);
      setMade(signed);
      onSigned(signed);
    } catch (e) {
      appToast.error("Couldn't sign the message", String(e));
    }
    setBusy(false);
  }

  return (
    <div className="relative grid">
      <div className="sig-pane" data-out={made !== null} inert={made !== null}>
        <AlertDialogTitle>Sign message</AlertDialogTitle>
        <Select value={addressId} onValueChange={setAddressId}>
          <SelectTrigger
            aria-label="Address"
            className="address-new-field w-full"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent position="popper" className="z-80">
            {addresses.map((a) => (
              <SelectItem key={a.id} value={a.id}>
                {a.label ? (
                  <DiscreetValue kind="label">{a.label}</DiscreetValue>
                ) : (
                  <ShortAddress address={a.address} />
                )}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Textarea
          autoFocus
          aria-label="Message"
          placeholder="Message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="address-new-field max-h-48 min-h-28"
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={!ready} onClick={() => void sign()}>
            <Swap
              states={[
                { on: !busy, content: "Sign" },
                {
                  on: busy,
                  content: (
                    <IconLoader2
                      aria-label="Signing"
                      className="size-4 motion-safe:animate-spin"
                    />
                  ),
                },
              ]}
            />
          </Button>
        </AlertDialogFooter>
      </div>
      {made && (
        <div className="sig-pane sig-pane-in">
          <h2 className="font-heading text-base font-medium">Signed</h2>
          <div className="sig-well grow">
            <SignatureText text={made.signature} className="text-xs" />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>Done</AlertDialogCancel>
            <CopySignature text={made.signature} label="Copy" />
          </AlertDialogFooter>
        </div>
      )}
    </div>
  );
}

export function SignDialog({
  open,
  addresses,
  initial,
  onOpenChange,
  onSigned,
}: {
  open: boolean;
  addresses: WalletAddress[];
  initial?: string;
  onOpenChange: (open: boolean) => void;
  onSigned: (made: SignedMessage) => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size="sm"
        className="address-new-dialog max-w-96!"
        onOverlayClick={() => onOpenChange(false)}
      >
        <span aria-hidden className="address-surface-texture" />
        <SignForm addresses={addresses} initial={initial} onSigned={onSigned} />
      </AlertDialogContent>
    </AlertDialog>
  );
}
