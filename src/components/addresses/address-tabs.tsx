import { UnderlineTabs } from "@/components/app/underline-tabs/underline-tabs";
import type { AddressKind } from "@/lib/ipc";
import { KIND_LABEL } from "./address-text";

const KINDS: AddressKind[] = ["unified", "transparent"];
const OPTIONS = KINDS.map((value) => ({ value, label: KIND_LABEL[value] }));

export function AddressTabs({
  kind,
  onChange,
}: {
  kind: AddressKind;
  onChange: (kind: AddressKind) => void;
}) {
  return <UnderlineTabs value={kind} options={OPTIONS} onChange={onChange} />;
}
