import {
  useCanGoBack,
  useNavigate,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { IconArrowLeft } from "@tabler/icons-react";
import { ShortAddress } from "@/components/addresses/address-text";
import { TxList } from "@/components/app/tx-list/tx-list";
import { DiscreetValue } from "@/components/ui/discreet-value/discreet-value";
import { useWalletData } from "@/hooks/use-wallet-data";

export function AddressPaymentsPage() {
  const { addressId } = useParams({
    from: "/app/addresses/$addressId/payments",
  });
  const router = useRouter();
  const navigate = useNavigate();
  const canGoBack = useCanGoBack();
  const { addresses, txs } = useWalletData();

  const address = addresses.find((a) => a.id === addressId);
  const paid = new Set(address?.txids);
  const payments = txs.filter((tx) => paid.has(tx.txid));

  function goBack() {
    if (canGoBack) router.history.back();
    else
      void navigate({
        to: "/addresses",
        search: {
          kind: address?.kind === "transparent" ? "transparent" : undefined,
          address: addressId,
        },
      });
  }

  return (
    <>
      <button
        type="button"
        onClick={goBack}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <IconArrowLeft className="size-4" />
        Back
      </button>
      <header className="flex flex-col gap-1">
        <h1 className="font-heading text-xl font-bold">Received payments</h1>
        {address && (
          <p className="flex items-baseline gap-2 text-sm text-muted-foreground">
            {address.label && (
              <DiscreetValue kind="label" className="text-foreground">
                {address.label}
              </DiscreetValue>
            )}
            <ShortAddress address={address.address} />
          </p>
        )}
      </header>
      <section className="rounded-2xl border border-border bg-card p-6">
        <TxList txs={payments} />
      </section>
    </>
  );
}
