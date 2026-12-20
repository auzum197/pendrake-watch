import { useState } from "react";
import {
  IconCircleCheck,
  IconCircleX,
  IconEye,
  IconKey,
} from "@tabler/icons-react";
import { ShortAddress } from "@/components/addresses/address-text";
import { HelpTip } from "@/components/addresses/help-tip";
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
import { Input } from "@/components/ui/input/input";
import { Mirage } from "@/components/ui/mirage/mirage";
import { Textarea } from "@/components/ui/textarea/textarea";
import {
  verifySignature,
  type SignatureClaim,
  type SignatureVerdict,
  type WalletAddress,
} from "@/lib/ipc";
import { CLAIM_LABEL } from "./signature-parts";

const CLAIMS = [
  { value: "spend", icon: IconKey },
  { value: "receive", icon: IconEye },
] as const;

function reason(
  verdict: SignatureVerdict,
  claim: SignatureClaim,
  network: string,
): string {
  if (verdict === "notAnAddress") return `Not a ${network} address`;
  if (verdict === "noOrchardReceiver")
    return "The address has no Orchard receiver";
  return `${CLAIM_LABEL[claim]} on ${network}`;
}

function Verdict({
  verdict,
  claim,
  network,
  own,
}: {
  verdict: SignatureVerdict;
  claim: SignatureClaim;
  network: string;
  own: WalletAddress | undefined;
}) {
  const valid = verdict === "valid";
  const Icon = valid ? IconCircleCheck : IconCircleX;
  return (
    <div role="status" className="sig-verdict" data-valid={valid}>
      <Icon aria-hidden className="sig-verdict-icon size-12" stroke={1.4} />
      <div className="flex flex-col items-center gap-0.5">
        <strong className="font-heading text-lg font-semibold">
          {valid ? "Valid" : "Not valid"}
        </strong>
        <span className="text-sm text-muted-foreground">
          {reason(verdict, claim, network)}
        </span>
      </div>
      {valid && (
        <p className="flex items-baseline gap-2 text-sm">
          {own &&
            (own.label ? (
              <DiscreetValue kind="label" className="font-medium">
                {own.label}
              </DiscreetValue>
            ) : (
              <ShortAddress address={own.address} />
            ))}
          <span className="text-pool-orchard">Orchard</span>
        </p>
      )}
    </div>
  );
}

function VerifyForm({
  network,
  addresses,
}: {
  network: string;
  addresses: WalletAddress[];
}) {
  const [claim, setClaim] = useState<SignatureClaim | null>(null);
  const [address, setAddress] = useState("");
  const [message, setMessage] = useState("");
  const [signature, setSignature] = useState("");
  const [busy, setBusy] = useState(false);
  const [verdict, setVerdict] = useState<SignatureVerdict | null>(null);
  const out = busy || verdict !== null;
  const ready =
    claim !== null &&
    address.trim() !== "" &&
    message !== "" &&
    signature.trim() !== "";

  async function verify() {
    if (claim === null) return;
    setBusy(true);
    try {
      const answer = await verifySignature({
        claim,
        address,
        message,
        signature,
      });
      setVerdict(answer);
    } catch (e) {
      appToast.error("Couldn't verify the signature", String(e));
    }
    setBusy(false);
  }

  return (
    <div className="relative grid">
      <div className="sig-pane" data-out={out} inert={out}>
        <div className="flex h-7 items-center justify-between">
          <AlertDialogTitle>Verify</AlertDialogTitle>
          <HelpTip label="What does each claim prove?">
            <p>Spend authority: the signer controls the address.</p>
            <p>
              Receive authority: the signer holds its incoming viewing key. Each
              holder of that key can sign.
            </p>
            <p>Both cover the Orchard receiver only.</p>
          </HelpTip>
        </div>
        <div
          role="radiogroup"
          aria-label="Claim to verify"
          className="grid grid-cols-2 gap-2"
        >
          {CLAIMS.map(({ value, icon: Icon }) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={claim === value}
              onClick={() => setClaim(value)}
              className="sig-claim"
            >
              <Icon aria-hidden className="size-4.5" stroke={1.6} />
              {CLAIM_LABEL[value]}
            </button>
          ))}
        </div>
        <Input
          aria-label={`Address on ${network}`}
          placeholder={`Address on ${network}`}
          spellCheck={false}
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          className="address-new-field font-mono"
        />
        <Textarea
          aria-label="Message"
          placeholder="Message"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          className="address-new-field max-h-32 min-h-16"
        />
        <Textarea
          aria-label="Signature"
          placeholder="Signature"
          spellCheck={false}
          value={signature}
          onChange={(e) => setSignature(e.target.value)}
          className="address-new-field max-h-28 min-h-16 font-mono text-xs! break-all"
        />
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <Button disabled={!ready} onClick={() => void verify()}>
            Verify
          </Button>
        </AlertDialogFooter>
      </div>
      {out && (
        <div className="sig-pane sig-pane-in">
          <div className="flex grow items-center justify-center">
            {verdict !== null && claim !== null ? (
              <Verdict
                verdict={verdict}
                claim={claim}
                network={network}
                own={addresses.find((a) => a.address === address.trim())}
              />
            ) : (
              <Mirage size={40} label="Verifying" />
            )}
          </div>
          <AlertDialogFooter>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => setVerdict(null)}
            >
              Edit
            </Button>
            <AlertDialogCancel>Done</AlertDialogCancel>
          </AlertDialogFooter>
        </div>
      )}
    </div>
  );
}

export function VerifyDialog({
  open,
  network,
  addresses,
  onOpenChange,
}: {
  open: boolean;
  network: string;
  addresses: WalletAddress[];
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent
        size="sm"
        className="address-new-dialog max-w-96!"
        onOverlayClick={() => onOpenChange(false)}
      >
        <span aria-hidden className="address-surface-texture" />
        <VerifyForm network={network} addresses={addresses} />
      </AlertDialogContent>
    </AlertDialog>
  );
}
