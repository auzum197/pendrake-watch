import { useState } from "react";
import { getRouteApi, Link } from "@tanstack/react-router";
import {
  IconArrowLeft,
  IconShieldCheck,
  IconWriting,
} from "@tabler/icons-react";
import { SignDialog } from "@/components/signatures/sign-dialog";
import { SignatureList } from "@/components/signatures/signature-list";
import {
  NETWORK_LABEL,
  canSign,
} from "@/components/signatures/signature-parts";
import { VerifyDialog } from "@/components/signatures/verify-dialog";
import { Button } from "@/components/ui/button/button";
import { useSignatures } from "@/hooks/use-signatures";
import { useWalletData } from "@/hooks/use-wallet-data";
import "@/components/addresses/addresses.css";
import "@/components/signatures/signatures.css";

const route = getRouteApi("/app/addresses/signatures");

export function SignaturesPage() {
  const { addresses, wallet } = useWalletData();
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const { signed, add } = useSignatures(wallet?.walletId);
  const [open, setOpen] = useState<string | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [signing, setSigning] = useState(false);

  const signable = addresses.filter(canSign);
  const preset = signable.find((a) => a.id === search.sign)?.id;

  function closeSign(next: boolean) {
    setSigning(next);
    if (!next && search.sign) void navigate({ search: {}, replace: true });
  }

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
      <Link
        to="/addresses"
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <IconArrowLeft className="size-4" />
        Addresses
      </Link>
      <header className="flex items-center justify-between">
        <h1 className="font-heading text-xl font-bold">Signatures</h1>
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => setVerifying(true)}>
            <IconShieldCheck />
            Verify
          </Button>
          <Button
            size="sm"
            disabled={signable.length === 0}
            onClick={() => setSigning(true)}
          >
            <IconWriting />
            Sign
          </Button>
        </div>
      </header>

      {signed.length > 0 && (
        <SignatureList
          signed={signed}
          addresses={addresses}
          fresh={fresh}
          open={open}
          onOpen={setOpen}
        />
      )}

      <SignDialog
        open={signing || preset !== undefined}
        addresses={signable}
        initial={preset}
        onOpenChange={closeSign}
        onSigned={(made) => {
          add(made);
          setFresh(made.id);
          setOpen(made.id);
        }}
      />
      <VerifyDialog
        open={verifying}
        network={NETWORK_LABEL[wallet?.network ?? "mainnet"]}
        addresses={addresses}
        onOpenChange={setVerifying}
      />
    </div>
  );
}
