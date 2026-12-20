import { useState } from "react";
import { IconCheck, IconLoader2, IconX } from "@tabler/icons-react";
import { AddressCell } from "@/components/addresses/address-text";
import { appToast } from "@/components/app/app-toast/app-toast";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { formatTxDate } from "@/lib/format";
import {
  verifySignature,
  type SignedMessage,
  type WalletAddress,
} from "@/lib/ipc";
import { CopySignature, SignatureText, Swap } from "./signature-parts";

type Check = "busy" | "valid" | "invalid";

function Recheck({
  check,
  onClick,
}: {
  check: Check | undefined;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={check === "busy"}
      data-check={check}
      title={check === "valid" ? "Receive authority, Orchard" : undefined}
      onClick={onClick}
      className="sig-recheck"
    >
      <Swap
        states={[
          { on: check === undefined, content: "Verify" },
          {
            on: check === "busy",
            content: (
              <IconLoader2
                aria-label="Verifying"
                className="size-4 motion-safe:animate-spin"
              />
            ),
          },
          {
            on: check === "valid",
            content: (
              <>
                <IconCheck aria-hidden className="size-4" />
                Valid
              </>
            ),
          },
          {
            on: check === "invalid",
            content: (
              <>
                <IconX aria-hidden className="size-4" />
                Not valid
              </>
            ),
          },
        ]}
      />
    </button>
  );
}

export function SignatureList({
  signed,
  addresses,
  fresh,
  open,
  onOpen,
}: {
  signed: SignedMessage[];
  addresses: WalletAddress[];
  fresh: string | null;
  open: string | null;
  onOpen: (id: string | null) => void;
}) {
  const [checks, setChecks] = useState<Record<string, Check | undefined>>({});

  async function recheck(s: SignedMessage, address: string) {
    setChecks((all) => ({ ...all, [s.id]: "busy" }));
    try {
      const verdict = await verifySignature({
        claim: "receive",
        address,
        message: s.message,
        signature: s.signature,
      });
      setChecks((all) => ({
        ...all,
        [s.id]: verdict === "valid" ? "valid" : "invalid",
      }));
    } catch (e) {
      setChecks((all) => ({ ...all, [s.id]: undefined }));
      appToast.error("Couldn't verify the signature", String(e));
    }
  }

  return (
    <div className="text-sm">
      <div className="sig-cols pb-3 text-xs text-muted-foreground">
        <span>Message</span>
        <span>Address</span>
        <span className="text-right">Signed</span>
      </div>
      <ul className="border-t border-border">
        {signed.map((s) => {
          const on = open === s.id;
          const from = addresses.find((a) => a.id === s.addressId);
          return (
            <li
              key={s.id}
              data-on={on}
              data-fresh={fresh === s.id}
              className="sig-row border-b border-border"
            >
              <div className="sig-head sig-cols min-h-12 py-2">
                <button
                  type="button"
                  aria-expanded={on}
                  aria-label="Show signature"
                  onClick={() => onOpen(on ? null : s.id)}
                />
                <span className={on ? "" : "truncate"}>
                  <DiscreetValue kind="memo">{s.message}</DiscreetValue>
                </span>
                {from ? (
                  <AddressCell
                    address={from.address}
                    label={from.label ?? undefined}
                  />
                ) : (
                  <span />
                )}
                <span className="text-right text-muted-foreground">
                  <DiscreetValue kind="date">
                    {formatTxDate(s.time)}
                  </DiscreetValue>
                </span>
              </div>
              <div className="sig-fold" data-open={on} inert={!on}>
                <div>
                  <div className="flex flex-col gap-3 px-2 pb-4">
                    <SignatureText
                      text={s.signature}
                      className="max-w-2xl text-xs leading-relaxed text-muted-foreground"
                    />
                    <div className="flex min-h-10 items-center gap-2">
                      <CopySignature
                        text={s.signature}
                        label="Copy signature"
                      />
                      {from && (
                        <Recheck
                          check={checks[s.id]}
                          onClick={() => void recheck(s, from.address)}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
