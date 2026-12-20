import type {
  SignatureClaim,
  SignatureVerdict,
  SignedMessage,
  WalletAddress,
} from "../ipc";
import { hashSeed, rng } from "./prng";

const PREFIX: Record<SignatureClaim, string> = {
  spend: "ZOrchAddrSig:",
  receive: "ZOrchRecvSig:",
};
const RECEIVE_BYTES = 65;
const TAG_BYTES = 8;
const DAY = 86_400;
const SEEDS = [
  "Exchange withdrawal check 7F3K-22",
  "Login to zechub.wiki, nonce 84c1f0",
  "Donation receipt, December",
  "Proof of reserves at block 3214880",
];

function tag(address: string, message: string): number[] {
  const bytes = rng(hashSeed(`${address}\n${message}`));
  return Array.from({ length: TAG_BYTES }, () => bytes.int(0, 255));
}

export function canSign(address: WalletAddress): boolean {
  return (
    address.kind === "unified" &&
    address.receivers.some((r) => r.pool === "orchard")
  );
}

export function fakeSignature(
  address: string,
  message: string,
  salt: number,
): string {
  const random = rng(salt);
  const noise = Array.from({ length: RECEIVE_BYTES - TAG_BYTES }, () =>
    random.int(0, 255),
  );
  const bytes = [...tag(address, message), ...noise];
  return PREFIX.receive + btoa(String.fromCharCode(...bytes));
}

export function fakeVerdict(
  claim: SignatureClaim,
  address: string,
  message: string,
  signature: string,
): SignatureVerdict {
  const to = address.trim();
  if (/^(t|zs|tex)/.test(to)) return "noOrchardReceiver";
  if (!/^z?u(test|regtest)?1/.test(to)) return "notAnAddress";
  const text = signature.trim();
  if (!text.startsWith(PREFIX[claim])) return "invalid";
  const encoded = text.slice(PREFIX[claim].length);
  if (claim === "spend") return encoded.length > 40 ? "valid" : "invalid";
  const expected = btoa(String.fromCharCode(...tag(to, message)));
  return encoded.startsWith(expected.slice(0, 10)) ? "valid" : "invalid";
}

export function seedSigned(
  addresses: WalletAddress[],
  seed: number,
  now: number,
): SignedMessage[] {
  const signable = addresses.filter(canSign);
  if (signable.length === 0) return [];
  return SEEDS.map((message, i) => {
    const { id, address } = signable[i % signable.length];
    const signature = fakeSignature(address, message, seed + i);
    return {
      id: `seed-${i}`,
      addressId: id,
      message,
      signature,
      time: now - DAY * (1 + i * i * 4),
    };
  });
}
