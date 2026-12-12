import { useLayoutEffect, useState } from "react";
import { AddressList } from "@/components/addresses/address-list";
import { AddressPanel } from "@/components/addresses/address-panel";
import { AddressTabs } from "@/components/addresses/address-tabs";
import {
  NewAddressButton,
  NewAddressDialog,
} from "@/components/addresses/new-address-dialog";
import { appToast } from "@/components/app/app-toast/app-toast";
import { reloadWalletData, useWalletData } from "@/hooks/use-wallet-data";
import {
  newAddress,
  setAddressLabel,
  type AddressKind,
  type NewAddress,
  type WalletAddress,
} from "@/lib/ipc";
import "@/components/addresses/addresses.css";

type Selection = { id: string; row: HTMLElement };

export function AddressesPage() {
  const { addresses } = useWalletData();
  const [kind, setKind] = useState<AddressKind>("unified");
  const [selection, setSelection] = useState<Selection | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const listed = addresses.filter((a) => a.kind === kind);
  const selected = listed.find((a) => a.id === selection?.id) ?? null;

  useLayoutEffect(() => {
    if (!pending) return;
    const row = document.querySelector<HTMLElement>(
      `[data-address-id="${pending}"] > button`,
    );
    if (!row) return;
    setSelection({ id: pending, row });
    setPending(null);
  }, [pending, listed.length]);

  function select(address: WalletAddress, row: HTMLElement) {
    setSelection(selected?.id === address.id ? null : { id: address.id, row });
  }

  async function create(spec: NewAddress) {
    try {
      const made = await newAddress(spec);
      setCreating(false);
      setKind(made.kind);
      setPending(made.id);
      reloadWalletData();
    } catch (e) {
      appToast.error("Couldn't make the address", String(e));
    }
  }

  async function rename(id: string, label: string) {
    try {
      await setAddressLabel(id, label);
      reloadWalletData();
    } catch (e) {
      appToast.error("Couldn't save the label", String(e));
    }
  }

  return (
    <>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <h1 className="font-heading text-xl font-bold">Addresses</h1>

        <div className="flex flex-col gap-4">
          <div className="relative">
            <AddressTabs kind={kind} onChange={setKind} />
            <NewAddressButton onClick={() => setCreating(true)} />
          </div>
          <AddressList
            kind={kind}
            addresses={listed}
            selected={selected?.id ?? null}
            onSelect={select}
          />
        </div>
      </div>

      <AddressPanel
        address={selected}
        anchor={selected ? (selection?.row ?? null) : null}
        onLabel={(label) => {
          if (selected) void rename(selected.id, label);
        }}
        onClose={() => setSelection(null)}
      />

      <NewAddressDialog
        open={creating}
        initialKind={kind}
        onOpenChange={setCreating}
        onCreate={create}
      />
    </>
  );
}
