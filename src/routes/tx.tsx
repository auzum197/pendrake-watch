import { useEffect, useMemo, useState } from "react";
import { useCanGoBack, useParams, useRouter } from "@tanstack/react-router";
import { IconArrowLeft } from "@tabler/icons-react";
import { getTransaction, onSyncEvent, type Tx } from "@/lib/ipc";
import { priceLookup } from "@/lib/format";
import { getCachedTx, getCachedWallet } from "@/hooks/use-wallet-data";
import { usePriceData } from "@/hooks/use-price-data";
import { flagReturnRow } from "@/components/app/return-flash";
import { TxDetail } from "@/components/app/tx-detail/tx-detail";

export function TxDetailPage() {
  const { txid } = useParams({ strict: false }) as { txid: string };
  const router = useRouter();
  const canGoBack = useCanGoBack();
  // Seed from the list snapshot already in memory so a click renders the detail
  // at once; the cached Tx carries its notes. A cold deep-link has no cache hit
  // and falls back to the fetch-and-poll below.
  const [fetched, setFetched] = useState<Tx | null>(null);
  const [settled, setSettled] = useState<string | null>(null);
  const tx = fetched?.txid === txid ? fetched : getCachedTx(txid);
  const loading = tx === null && settled !== txid;

  // Per-transaction USD is the ZEC amount marked against the price on the day it
  // landed (docs/adr/0008), so it reads as the value at the time, not today. Only
  // shown when fiat is enabled; the price series comes from the same daemon cache.
  const fiatEnabled = getCachedWallet()?.fiatEnabled ?? false;
  const price = usePriceData(fiatEnabled);
  const usdAt = useMemo(() => priceLookup(price.history), [price.history]);
  const usdOf = (shown: Tx) => {
    if (!fiatEnabled) return undefined;
    const p = usdAt(shown.datetime);
    if (p === null) return price.loaded ? null : "loading";
    return (Number(BigInt(shown.valueZat)) / 1e8) * p;
  };

  // Flag this row so the list flashes it on arrival, then return to wherever the
  // detail was opened from. A real history pop lets scroll restoration put the
  // list back at its offset; a cold deep-link open has nothing to pop, so fall
  // back to the dashboard.
  const goBack = () => {
    flagReturnRow(txid);
    if (canGoBack) router.history.back();
    else router.navigate({ to: "/dashboard" });
  };

  useEffect(() => {
    let active = true;
    async function find() {
      const found = await getTransaction(txid).catch(() => null);
      if (!active) return;
      // Keep a cache-seeded render if the daemon hasn't repopulated it yet, so a
      // background refetch never blanks a tx that's already on screen.
      if (found) setFetched(found);
      setSettled(txid);
      return found != null;
    }
    // Refresh in the background even on a cache hit, so a confirmed/updated tx
    // reflects the latest daemon state.
    find();
    const hadCacheHit = getCachedTx(txid) !== null;
    // Only a cold open (no cache hit) needs the discovery listener and poll: the
    // daemon may still be repopulating, so retry until the tx resolves.
    if (hadCacheHit) {
      return () => {
        active = false;
      };
    }
    const unlisten = onSyncEvent((ev) => {
      if (active && (ev.event === "transaction" || ev.event === "finished")) {
        find();
      }
    });
    const timer = setInterval(() => {
      find().then((done) => {
        if (done) clearInterval(timer);
      });
    }, 2000);
    return () => {
      active = false;
      clearInterval(timer);
      unlisten.then((fn) => fn()).catch(() => {});
    };
  }, [txid]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-6">
      <button
        type="button"
        onClick={goBack}
        className="flex w-fit items-center gap-1 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <IconArrowLeft className="size-4" />
        Back
      </button>

      {loading && !tx && (
        <p className="text-sm text-muted-foreground">Looking up transaction…</p>
      )}

      {!loading && !tx && (
        <p className="text-sm text-muted-foreground">
          This transaction isn't in the wallet yet. It may still be syncing.
        </p>
      )}

      {tx && <TxDetail tx={tx} usd={usdOf(tx)} />}
    </div>
  );
}
