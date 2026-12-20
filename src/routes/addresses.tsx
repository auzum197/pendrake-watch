import { useState } from "react";
import { getRouteApi, Link } from "@tanstack/react-router";
import { IconSignature } from "@tabler/icons-react";
import { Tooltip } from "radix-ui";
import { AddressList } from "@/components/addresses/address-list";
import { AddressPanel } from "@/components/addresses/address-panel";
import { AddressTabs } from "@/components/addresses/address-tabs";
import {
  NewAddressButton,
  NewAddressDialog,
} from "@/components/addresses/new-address-dialog";
import { appToast } from "@/components/app/app-toast/app-toast";
import { Button } from "@/components/ui/button/button";
import { reloadWalletData, useWalletData } from "@/hooks/use-wallet-data";
import {
  newAddress,
  previewAddress,
  setAddressLabel,
  type AddressKind,
  type AddressPreview,
  type NewAddress,
  type WalletAddress,
} from "@/lib/ipc";
import "@/components/addresses/addresses.css";

const route = getRouteApi("/app/addresses");

export function AddressesPage() {
  const { addresses, sync } = useWalletData();
  const chainTip = sync?.chainTip ?? 0;
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const kind = search.kind ?? "unified";
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [creating, setCreating] = useState(false);
  const [preview, setPreview] = useState<AddressPreview | null>(null);
  const [previewing, setPreviewing] = useState(false);

  const listed = addresses.filter((a) => a.kind === kind);
  const selected = listed.find((a) => a.id === search.address) ?? null;

  function show(kind: AddressKind, address?: string) {
    void navigate({
      search: {
        kind: kind === "transparent" ? kind : undefined,
        address,
      },
      replace: true,
      resetScroll: false,
    });
  }

  function select(address: WalletAddress) {
    show(kind, selected?.id === address.id ? undefined : address.id);
  }

  async function startCreating() {
    setPreview(null);
    setPreviewing(true);
    setCreating(true);
    try {
      setPreview(await previewAddress());
    } catch (e) {
      appToast.error("Couldn't preview the address", String(e));
    }
    setPreviewing(false);
  }

  async function create(spec: NewAddress) {
    try {
      const made = await newAddress(spec);
      setCreating(false);
      show(made.kind, made.id);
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
    <Tooltip.Provider delayDuration={200} skipDelayDuration={400}>
      <div className="mx-auto flex w-full max-w-4xl flex-col gap-6">
        <h1 className="font-heading text-xl font-bold">Addresses</h1>

        <div className="flex flex-col gap-4">
          <div className="relative">
            <AddressTabs kind={kind} onChange={(next) => show(next)} />
            <div className="absolute -top-1.5 right-0 flex gap-1">
              <Button variant="ghost" size="sm" asChild>
                <Link to="/addresses/signatures">
                  <IconSignature />
                  Signatures
                </Link>
              </Button>
              <NewAddressButton onClick={() => void startCreating()} />
            </div>
          </div>
          <AddressList
            kind={kind}
            addresses={listed}
            chainTip={chainTip}
            selected={selected?.id ?? null}
            onSelect={select}
            onAnchor={setAnchor}
          />
        </div>
      </div>

      <AddressPanel
        address={anchor ? selected : null}
        chainTip={chainTip}
        anchor={anchor}
        onLabel={(label) => {
          if (selected) void rename(selected.id, label);
        }}
        onPayments={() => {
          if (selected)
            void navigate({
              to: "/addresses/$addressId/payments",
              params: { addressId: selected.id },
            });
        }}
        onSign={() => {
          if (selected)
            void navigate({
              to: "/addresses/signatures",
              search: { sign: selected.id },
            });
        }}
        onClose={() => show(kind)}
      />

      <NewAddressDialog
        open={creating}
        initialKind={kind}
        preview={preview}
        previewing={previewing}
        onOpenChange={setCreating}
        onCreate={create}
      />
    </Tooltip.Provider>
  );
}
