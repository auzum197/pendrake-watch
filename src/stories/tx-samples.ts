import type { Pool, Tx, TxInput } from "@/lib/ipc";

const RECEIVED_TXID =
  "7c1f0a52be9d4e6f8a3b5c7d9e1f2a4b6c8d0e2f4a6b8c0d1e3f5a7b9c1d3e5f";

const spend = (pool: Pool, valueZat: string, outputIndex: number): TxInput => ({
  pool,
  valueZat,
  txid: RECEIVED_TXID,
  outputIndex,
});

const ALICE =
  "zu1k7q2m9x4v8n3p5r6t0w2y4a6c8e0g2j4l6n8q0s2u4w6y8a0c2e4g6j8l0n2q4s6u8w0y2a4c6e8g";
const BOB =
  "zu1p3d5f7h9kem3n5q7s9uew3y5a7c9eeg3j5l7n9per3t5v7x9zeb3d5f7h9kem3n5q7s9uew3y5a7c";
const SHOP = "t1XbT4vZ8nQ2mK6pR9sW3yC5dF7hJ1kLa";

export const TX_SAMPLES: { name: string; tx: Tx }[] = [
  {
    name: "Sent to three pools",
    tx: {
      txid: "c4e8b2f6a09d3c7e1b5f8a2d6c9e3b7f1a4d8c2e6b9f3a7d1c5e8b2f6a0d4c7e",
      datetime: 1_797_250_000,
      blockHeight: 3_674_406,
      kind: "sent",
      sendKind: "send",
      valueZat: "685000000",
      netZat: "-685030000",
      feeZat: "30000",
      status: "confirmed",
      inputs: [
        spend("ironwood", "500000000", 0),
        spend("ironwood", "310000000", 1),
      ],
      counts: [
        { pool: "transparent", inputs: 0, outputs: 1 },
        { pool: "sapling", inputs: 0, outputs: 1 },
        { pool: "ironwood", inputs: 5, outputs: 5 },
      ],
      notes: [
        {
          pool: "ironwood",
          direction: "sent",
          outputIndex: 0,
          valueZat: "300000000",
          recipient: ALICE,
          memo: "Deposit for the flat. The second part follows in the same transaction, as we agreed on Monday.",
        },
        {
          pool: "ironwood",
          direction: "sent",
          outputIndex: 1,
          valueZat: "100000000",
          recipient: ALICE,
        },
        {
          pool: "sapling",
          direction: "sent",
          outputIndex: 0,
          valueZat: "250000000",
          recipient: BOB,
          memo: "Invoice 2041",
        },
        {
          pool: "transparent",
          direction: "sent",
          outputIndex: 0,
          valueZat: "35000000",
          recipient: SHOP,
        },
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 3,
          valueZat: "100000000",
        },
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 4,
          valueZat: "24970000",
        },
      ],
    },
  },
  {
    name: "Received in two pools",
    tx: {
      txid: "1b8e5d2f9a6c3e0b7d4f1a8c5e2b9d6f3a0c7e4b1d8f5a2c9e6b3d0f7a4c1e8b",
      datetime: 1_796_900_000,
      blockHeight: 3_669_755,
      kind: "received",
      valueZat: "320000000",
      netZat: "320000000",
      feeZat: "20000",
      status: "confirmed",
      inputs: [],
      counts: [
        { pool: "ironwood", inputs: 2, outputs: 2 },
        { pool: "sapling", inputs: 1, outputs: 2 },
      ],
      notes: [
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 0,
          valueZat: "200000000",
        },
        {
          pool: "sapling",
          direction: "received",
          outputIndex: 0,
          valueZat: "120000000",
        },
      ],
    },
  },
  {
    name: "One payment",
    tx: {
      txid: "a91c4d7e2f8b3a6059d1c7e4f2b8a3d6051e9c7b4f2d8a3e6b0519c7d4e2f8a1",
      datetime: 1_797_100_000,
      blockHeight: 3_672_418,
      kind: "sent",
      sendKind: "send",
      valueZat: "150000000",
      netZat: "-150015000",
      feeZat: "15000",
      status: "confirmed",
      inputs: [
        spend("orchard", "120000000", 0),
        spend("orchard", "64000000", 1),
        spend("orchard", "8250000", 2),
      ],
      counts: [{ pool: "orchard", inputs: 3, outputs: 3 }],
      notes: [
        {
          pool: "orchard",
          direction: "sent",
          outputIndex: 0,
          valueZat: "150000000",
          recipient: ALICE,
          memo: "Rent for January, thank you!",
        },
        {
          pool: "orchard",
          direction: "received",
          outputIndex: 1,
          valueZat: "42235000",
        },
      ],
    },
  },
  {
    name: "Pool move, unknown input",
    tx: {
      txid: "e07a3d9c5b1f8e4a2d6c0b7f3e9a5d1c8b4f0e6a2d9c5b1f7e3a8d4c0b6f2e9a",
      datetime: 1_797_400_000,
      blockHeight: 3_676_390,
      kind: "sent",
      sendKind: "poolMove",
      movedTo: "ironwood",
      valueZat: "1840263000",
      netZat: "-2000",
      feeZat: "17000",
      status: "confirmed",
      inputs: [
        "900000000",
        "620000000",
        "210000000",
        "73500000",
        "20940000",
        "9300000",
        "3475000",
        "1550000",
        "1500000",
      ].map((value, i) => spend("orchard", value, i)),
      counts: [
        { pool: "ironwood", inputs: 2, outputs: 2 },
        { pool: "orchard", inputs: 10, outputs: 10 },
      ],
      notes: [
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 0,
          valueZat: "1840263000",
        },
        ...[1, 4, 7].map((outputIndex) => ({
          pool: "orchard" as const,
          direction: "received" as const,
          outputIndex,
          valueZat: "0",
        })),
      ],
    },
  },
  {
    name: "Received",
    tx: {
      txid: RECEIVED_TXID,
      datetime: 1_796_800_000,
      blockHeight: 3_668_432,
      kind: "received",
      valueZat: "500000000",
      netZat: "500000000",
      feeZat: "10000",
      status: "confirmed",
      inputs: [],
      counts: [{ pool: "orchard", inputs: 2, outputs: 2 }],
      notes: [
        {
          pool: "orchard",
          direction: "received",
          outputIndex: 0,
          valueZat: "500000000",
          memo: "Happy birthday",
        },
      ],
    },
  },
  {
    name: "To transparent",
    tx: {
      txid: "5f2a9c6e3b0d7f4a1c8e5b2d9f6a3c0e7b4d1f8a5c2e9b6d3f0a7c4e1b8d5f2a",
      datetime: 1_797_300_000,
      blockHeight: 3_675_068,
      kind: "sent",
      sendKind: "send",
      valueZat: "49990000",
      netZat: "-50005000",
      feeZat: "15000",
      status: "confirmed",
      inputs: [spend("orchard", "50005000", 0)],
      counts: [
        { pool: "transparent", inputs: 0, outputs: 1 },
        { pool: "orchard", inputs: 2, outputs: 2 },
      ],
      notes: [
        {
          pool: "transparent",
          direction: "sent",
          outputIndex: 0,
          valueZat: "49990000",
          recipient: SHOP,
        },
      ],
    },
  },
  {
    name: "Shielded",
    tx: {
      txid: "9d6f3c0a7e4b1d8f5c2a9e6b3d0f7c4a1e8b5d2f9c6a3e0b7d4f1c8a5e2b9d6f",
      datetime: 1_797_350_000,
      blockHeight: 3_675_730,
      kind: "sent",
      sendKind: "shield",
      valueZat: "79985000",
      netZat: "-15000",
      feeZat: "15000",
      status: "confirmed",
      inputs: [spend("transparent", "80000000", 0)],
      counts: [
        { pool: "transparent", inputs: 1, outputs: 0 },
        { pool: "ironwood", inputs: 2, outputs: 2 },
      ],
      notes: [
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 0,
          valueZat: "79985000",
        },
      ],
    },
  },
  {
    name: "Six recipients",
    tx: {
      txid: "3e7b0d4f8a1c5e9b2d6f0a3c7e1b4d8f5a9c2e6b0d3f7a1c4e8b5d9f2a6c0e3b",
      datetime: 1_797_420_000,
      blockHeight: 3_676_655,
      kind: "sent",
      sendKind: "send",
      valueZat: "210000000",
      netZat: "-210035000",
      feeZat: "35000",
      status: "confirmed",
      inputs: [spend("ironwood", "300000000", 0)],
      counts: [{ pool: "ironwood", inputs: 7, outputs: 7 }],
      notes: [
        ...["a", "c", "d", "e", "f", "g"].map((mark, i) => ({
          pool: "ironwood" as const,
          direction: "sent" as const,
          outputIndex: i,
          valueZat: String((6 - i) * 10_000_000),
          recipient: ALICE.replace("k7q2", `${mark}7q2`),
          memo: i < 2 ? `Salary, week ${50 + i}` : undefined,
        })),
        {
          pool: "ironwood",
          direction: "received",
          outputIndex: 6,
          valueZat: "89965000",
        },
      ],
    },
  },
];
