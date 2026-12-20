import { useEffect, useState } from "react";
import { appToast } from "@/components/app/app-toast/app-toast";
import { getSignatures, type SignedMessage } from "@/lib/ipc";

export function useSignatures(walletId: string | null | undefined) {
  const [held, setHeld] = useState<{
    walletId: string;
    signed: SignedMessage[];
  } | null>(null);

  useEffect(() => {
    if (!walletId) return;
    let stale = false;
    getSignatures().then(
      (signed) => {
        if (!stale) setHeld({ walletId, signed });
      },
      (e) => appToast.error("Couldn't load the signatures", String(e)),
    );
    return () => {
      stale = true;
    };
  }, [walletId]);

  const signed = held && held.walletId === walletId ? held.signed : [];

  function add(made: SignedMessage) {
    if (walletId) setHeld({ walletId, signed: [made, ...signed] });
  }

  return { signed, add };
}
