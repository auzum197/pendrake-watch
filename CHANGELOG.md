# Pendrake Watch — Update log

## 2026-12-20: address signatures

Addresses has a new Signatures page. A Wallet can sign a text message for one of its unified addresses, and the page lists the messages it signed. A row opens to show the signature, with a button that copies it and one that verifies it in place. The address panel has a Sign message row that opens the dialog for that address.

A Wallet has no spending key, so it signs with receive authority. That proves knowledge of the incoming viewing key of the address and no control of funds. The Verify dialog checks a signature of either Claim against any address of the Network: spend authority from a wallet that has the spending key, or receive authority. The Claim is picked before the check, and a valid result covers the Orchard receiver of the address only.

The list is kept in `wallets/<id>/signatures.dat`, sealed with the Passphrase, and is deleted with the Wallet. The reasons are in docs/adr/0017.

---

## 2026-12-19: one wallet file per Network

The Wallets of one Network now share one wallet file, `wallets/mainnet.dat` and its testnet and regtest siblings. Each Wallet used to have its own file and its own sync loop, so each one downloaded and scanned the same blocks. One loop per Network now scans each block once for all of them. The reasons are in docs/adr/0016.

The files of an existing install are merged the first time Pendrake can read them, at start for a plaintext store and at unlock for an encrypted one. The merge keeps the scanned data, so no Wallet scans again from its Birthday. An old file that does not merge is left in place and its Wallet shows as Unavailable. An earlier Pendrake cannot read the new layout.

The Indexer is now a setting of the Network. A change applies to every Wallet of that Network, also when it comes from the Indexer step of Add wallet.

A Wallet that is added to a Network with synced Wallets is scanned on its own from its Birthday, and the others read as synced during that time. Rescan of one Wallet does not touch the scanned data of the others.

Pendrake moved to the ekdromos release that has the merge of wallet files.

---

## 2026-12-18: transactions of one block in chain sequence

A send to a TEX address is two transactions in one block. The first moves the funds to a transparent address of the Wallet, and the second pays the TEX address from it. The list showed them in either sequence, because two transactions of one block were sorted by txid. They now follow the sequence of the block, and a transaction that the block data of the Indexer leaves out sorts after the transaction it spends from.

Pendrake moved to the ekdromos release that has this sort. That release no longer gives out the lock of the wallet, so the daemon reads everything through the public client methods. The payments of a shielded address come from the unified address that each note pays, and the inputs and outputs of each Pool come with the summary of the transaction. The Pools that a transaction touches beyond the Wallet's own notes are now listed as Sapling, Orchard, Ironwood.

The wallet file layout is now 44. Layouts 41 to 43 are still read, but an earlier Pendrake cannot open a file that this version has written. Each Wallet keeps its own file.

---

## 2026-12-17: transaction page and note timeline

The transaction page was rebuilt. A Pools tile shows where the value went and in which direction, with the amount, the recipients, the date, the block and the txid below it. Those stay in place for both tabs. Overview has the memos, the fee, the total and the value at the time. Notes draws each note the transaction consumed and created as a line into one small square. A click on an input opens the transaction that made it.

A Shield, a Send to self and a Pool move used to show as a Sent amount, although only the fee left the Wallet. They now have their own names and icons, and their amount has no minus sign. Change is marked as such, and a post-quantum transparent output is a Pool apart from the legacy one. When the known inputs do not cover what a transaction paid, the page says how much came from a note the Wallet does not know.

The Notes view has a second tab, Timeline. A click or a drag on the strip moves to a moment in the life of the Wallet, and the list shows the notes it held then.

The content of these pages no longer moves when a tab, a transaction or Discreet mode changes. Discreet mode also hides the Pool icon, the colour of each line and the Pool in "Moved to Ironwood".

---

## 2026-12-16: Revision 2 unified addresses

Pendrake moved to the ekdromos release that makes ZIP 316 Revision 2 the default for unified addresses and keeps the revision of each address in the wallet file. A new shielded address starts with `zu1`. An address made earlier keeps the `u1` form that its sender got. The receivers are the same in both forms, so a payment to either one arrives. The unified addresses of recipients in a transaction have the new form.

The wallet file layout is now 43. Layouts 41 and 42 are still read, but an earlier Pendrake cannot open a file that this version has written.

A sender without support for Revision 2 cannot read the new form, so the New address dialog has a choice between Revision 2, the default, and Revision 0. It replaces the locked Orchard and Sapling switches.

The dialog also shows the shortened address before it is made. `preview_address` derives it in the daemon and changes nothing in the Wallet.

A payment to a post-quantum address is a separate list in ekdromos now. The transaction page shows it as a transparent output with its `tu1` address, as before.

The dialog shows that address engraved on a metal plate, which turns a little toward the pointer, and the formats of each kind are in one menu. A full viewing key cannot derive a post-quantum receiver, so Transparent first shows two choices: import a post-quantum address, which is disabled until that import exists, or use a legacy one. A help icon says why. The accept of a legacy address lasts until the dialog closes.

---

## 2026-12-16: deep blue buttons

Every primary button is now a deep blue key, with the shading of the pearl key in the address panel: a gradient, a lighter edge and a dark line below that shortens on a press. Copy address keeps the pearl, since it confirms nothing. White text on it has an APCA contrast of Lc 90 or more, where the light blue gave Lc 53.

---

## 2026-12-16: caution sign on transparent addresses

Every transparent address now carries the caution sign in the Addresses list, with a tooltip that says it is a legacy address and not post-quantum secure. The line in the address panel uses the same sign. A row with a caution sign, Sapling ones included, is dimmed until the pointer is on it or it is open.

---

## 2026-12-16: sync errors on discarded nullifiers and stale commitments

A Wallet could stop with `action commitment: expected 32 bytes, found 0`. ekdromos discards the nullifiers of some scanned ranges and asks the Indexer for them again later. That answer carries the nullifier of each action and nothing else, and ekdromos read it as a full compact block. The new ekdromos release reads nullifiers on their own, so the sync goes on.

A Wallet could also stop with `Inserted root conflicts with existing root` on every retry. When the tip block was replaced at the start of a sync, the note commitments of the old block stayed in the wallet file. A sync now starts by removing the commitments above the last scanned block, which repairs a damaged file with no rescan.

The wallet file also kept every Ironwood nullifier of the chain since the Birthday. They are now removed after the scan, so the file gets smaller.

---

## 2026-12-16: NU8 on mainnet, transactions with unknown bundles

Pendrake moved to the ekdromos release that builds on zakura-common 7.0.0, which sets the mainnet NU8 activation at height 3,685,000. The wallet file layout is now 42. Layout 41 is still read, but an earlier Pendrake cannot open a file that this version has written.

A v7 transaction can carry a bundle type or variant that this version does not know, and such a transaction used to stop the sync. The sync now reads the bundles it knows, stores the transaction with its original bytes and goes on (`UnrecognizedBundlePolicy::Store`). Funds in an unknown bundle are missing from the amounts and the balance, so `Tx` gained an `unrecognized` flag and the transaction page shows a warning when it is set.

An address with a Sapling receiver now carries a caution sign beside Sapling, in the Addresses list and in the address panel. Its tooltip names the block at which Sapling closes, and once NU8 is active it says that Sapling can no longer receive. The daemon sends the height as `closesAt` on the receiver. Discreet mode hides the sign in the list.

The gRPC bindings ship with their generated code, so building no longer needs `protoc`.

---

## 2026-12-12: ekdromos for NU8, Orchard-only new addresses

Pendrake moved to the ekdromos release that builds on zakura-common 7.0.0-alpha.8, which adds NU8. NU8 is active on testnet from height 4,726,000 and has no mainnet height yet. The wallet file layout did not change.

A new unified address now carries the Orchard receiver only. The Sapling pool takes no new value from NU8 (ZIP 219), and ekdromos refuses a Sapling receiver in a new address once NU8 is active, so the Orchard and Sapling switches in the New address dialog are locked, Orchard on and Sapling off, and `new_address` lost the two fields. Addresses made earlier keep their Sapling receiver, and the Wallet still scans Sapling notes and shows the Sapling balance.

The Addresses view now says Shielded where it said Unified, on the tab, in the New address dialog and in the address panel. The wire kind is still `unified`.

A transparent address is a legacy one: it is not post-quantum secure, and a full viewing key cannot carry a post-quantum item, so Pendrake cannot make a better one. Selecting Transparent in the New address dialog now covers the form with that explanation, and the form comes back after "I understand". The accept lasts until the dialog closes. The panel of an existing transparent address carries one line that says the same.

A UFVK with a P2SH viewing item (ZIP 316 Revision 2) reports the transparent Pool.

---

## 2026-10-29: restart from the sync error pill

A Wallet that hits a sync error used to sit on an amber "Sync error" pill with nothing to do but wait out the engine's backoff, which doubles round after round. The pill on the dashboard is now a button: clicking it asks the daemon for a fresh round immediately (`restart_sync`), for the moment the cause is fixed — the router rebooted, the Indexer came back — and waiting feels silly. It starts no round the loop wouldn't start itself; if the Indexer is still down the round fails and the backoff resumes. Wrong chain stays inert, since retrying the same Indexer cannot fix an anchor mismatch; the Indexer switch in Settings remains the way out.

---

## 2026-10-29: testnet

Testnet is a supported network. A `uviewtest` UFVK, which onboarding used to refuse with an amber "not supported" verdict, now imports like any other key: the daemon opens it against the real testnet chain, and the Wallet syncs, notifies and switches like its mainnet siblings. The Indexer step opens on testnet's public default (`https://testnet.zec.rocks`, the same endpoint zingolib falls back to) with a custom entry beside it, and the Birthday is a block height only, since testnet's difficulty-reset emissions make a date-to-height projection untrustworthy. The sidebar's testnet Wallets carry the TAZ ticker. The faker grew a testnet chain, testnet address prefixes and a Testnet persona network, so the flow runs in the browser with no daemon. See docs/adr/0014.

---

## 2026-10-07: faker mode for the GUI

`VITE_FAKER=1` in dev swaps the daemon for an in-memory one, so the GUI runs in a plain browser with no daemon build, no Indexer and no chain. It seeds seven Wallets, one per state the UI draws (a long history, a busy shop with every Pool and a mempool entry, an unlabelled one, one mid Initial scan, a regtest one, an unreachable Indexer, an unopenable file), with deterministic and internally consistent data: balances are the sum of the unspent notes and every spend consumes real inputs. Blocks, payments, scan progress and the spot price keep moving while it runs. A flask button in the corner opens the Lab, an editor for everything the real daemon would keep on disk: the app settings, each Wallet's identity, persona and condition, and its history row by row, with the ledger re-derived from the edited rows. Edits persist in localStorage. `just dev-faker` starts it. The gate is the same as react-scan, so the fake is dead code in a production build.

---

## 2026-09-23: signed installers from a tag

Pushing a `vX.Y.Z` tag now builds every installer and publishes one GitHub release with all of them attached and a `SHA256SUMS` manifest. Before, each platform job created its own release and raced the others for the release object.

- macOS ships two DMGs, Apple Silicon and Intel, signed with the Developer ID certificate under the hardened runtime and notarized. Tauri signs and notarizes the `.app` and signs the disk image, and `scripts/notarize-dmg.sh` gives the DMG its own ticket and staples it, so Gatekeeper opens it without a warning.
- Linux ships `.deb`, `.rpm` and `.AppImage`, plus an Arch package built with `makepkg` from `packaging/arch/PKGBUILD`, which repackages the `.deb`.
- Windows ships the `.msi` and the NSIS `.exe`, still unsigned.
- A manual run of the workflow builds and uploads everything without publishing, so it can be tried from a branch. On a tag, the run stops early when the tag does not match the version in the files.
- `just bump <version>` rewrites the version in all six places it is declared, refreshes both lockfiles, checks they agree, and commits. `just stage-daemon-target <triple>` builds and stages the daemon for a cross target, and the macOS matrix uses it.

---

## 2026-09-22: a typed daemon protocol, generated GUI types, and a hardened socket

The daemon's method names were strings matched in three places by hand. They are now one `Call` enum in `pendrake-ipc`, with the spawn and locked-session policies as exhaustive matches on it, so a new method is a compile error until both are decided. The Tauri host builds the same enum instead of JSON, and `pendraked call` validates a request before sending it.

The GUI's wire types are generated from that crate by `just bindings` into `src/lib/generated/wire.ts`. `src/lib/ipc.ts` re-exports them, so nothing else changed its imports. Three fields now leave the wire when empty rather than sending null (a transaction's block height, a wallet state's fiat and discreet flags, and a balance's pools), which is what the hand-written types had always claimed.

`SyncStatus` in Rust is now a state enum: idle, syncing with its phase and estimate, or an error with its message and a single fault. The flat shape the GUI reads is unchanged.

Four fixes on the daemon's local boundary:

- The socket is created owner-only and the data dir is 0700, so no other local user can reach the wallet.
- A request line is capped at 64 KiB, so a peer that never sends a newline cannot exhaust the daemon's memory.
- The session passphrase, and every request line that might carry it, lives in zeroizing memory.
- A wrong passphrase costs a delay that doubles per consecutive miss up to five seconds, and checks run one at a time, so the constant-time compare is no longer an oracle at socket speed.

---

## 2026-09-22: rescan from the Wallet plate

Each Wallet's plate in Settings gains a Rescan button beside Use and Alerts. It opens a short confirmation naming the Birthday block, then queues a rescan on the daemon. The engine drops the scanned history and starts again from the Birthday, and the plate's sync ring falls to zero and refills as the scan runs.

- New `rescanWallet` daemon method, refused while locked or for an unavailable Wallet. It flags the Wallet, stops the in-flight round, and wakes the sync loop, which calls the engine's `rescan` instead of `sync` for that one round.
- A round cut short by a rescan does not report itself as finished, so the ring never flashes full before dropping.
- The snapshot caches are rebuilt right after the wallet is cleared, so balance and notes read empty rather than stale until the scan finds them again.

---

## 2026-09-22: zingolib pinned to stable-auz again

`chore/add-ironwood` was merged into `auzum197/zingolib` `stable-auz` (PR #10) and the branch was deleted upstream, so `zingolib`, `pepper-sync` and `zingolib-status` now track `stable-auz` at `e645fd03`. That line also brings the in-process mock indexer, the `zingolib-tui` crate and the removal of the spend code. Nothing in `pendrake-core` used the removed paths, so no source changes were needed.

---

## 2026-09-03: wallets get a home in Settings

Settings gains a Wallets category: a list of every Wallet on the left and a plate for the focused one on the right, with the LifeHash inside a sync ring, the name renamed in place, the fingerprint strip, balance, Birthday and Indexer, per-Wallet transaction alerts, Use and Remove.

- The UFVK a Wallet was imported from can be shown again: the plate keeps it blurred behind a capsule, and the Passphrase sharpens it until Hide. New `exportUfvk` daemon method, refused while locked.
- In the sidebar switcher, hovering a row or the head puts a ⋯ on the LifeHash, and right-click opens the same menu: Use, Rename, Wallet settings, Remove. Rename happens inline in the fold.
- `listWallets` summaries carry `notificationsEnabled` and `indexerUri`; `setNotifications` takes an optional Wallet id.
- The alert dialog now layers above the settings dialog, so Remove opened from Settings is visible.

The prototype that settled this design lives on the `prototype/wallet-manager` branch.

---

## 2026-09-02: the wallet switcher unfolds

The sidebar card unfolds the other Wallets over the nav, most recently used first, and ⌘K opens the same list as a searchable palette.

---

## 2026-09-02: every Wallet open and in Tip-follow

The daemon opens every Wallet on disk and syncs each one on its own.

- Switching only changes which Wallet is shown.
- Events, sync status and notification deep links carry the Wallet's id.
- The notification body names the Wallet.
- An unreachable Indexer notifies once per Indexer per outage.
- A Wallet whose file will not open loads as Unavailable.
- Replace is retired in favour of Remove and Add wallet.
- Start over wipes every Wallet.
- `active` became `selected` on the wire, `removeWallet` takes an id and `startOver` is a separate method.

---

## v0.1.1 — 2026-09-29

Hardening, receive QR, and UI polish on `feat/multi-wallet`. One wallet stays
active; sync still starts from the Sync chip.

### Added
- Receive QR on the active wallet card (UA + copy). Hidden while discreet or locked.
- Custom wallet labels.
- Lazy daemon start and optional stop-on-close.

### Security
- Socket `0600`, data dir `0700`.
- IPC request lines capped at 64 KiB.
- Session passphrase stored as `Zeroizing<String>`.
- Wrong-passphrase delay doubles per miss up to 5s.

### Fixed
- Persist chosen indexer URI on import.
- Discreet-mode display bug.
- Lock `zeroize` on `pendrake-core` so CI `--locked` builds.

### UI
- Sidebar `w-80`; switcher full card width; dark thin scrollbar.
- Window 1280×800 default, min 1100×720.
- Receive is an icon-only control (no border).
- Pool colors match ZecHub: Sapling gold, Orchard green, Ironwood red.


**Date:** 2026-08-17  
**Focus:** Ironwood (NU6.3) support, multi-wallet accounts, manual sync, local build hardening, onboarding indexer choice, Notes UI polish

---

## Branches

| Repo | Branch | Role |
|------|--------|------|
| **pendrake-watch** | `feat/multi-wallet` | This work: multi-wallet UI/daemon, manual sync, soft refresh, this changelog |
| **pendrake-watch** | `main` | Stable line; Ironwood UI/daemon mapping may land or already live separately |
| **zingolib** (`auzum197/zingolib`) | `stable-auz` | Current pin. Ironwood protocol (`IronwoodNote`, tree/actions fields, pepper-sync scan) merged in from `chore/add-ironwood`, plus mock indexer and spend-code removal |
| **zingolib** (earlier pin) | `chore/add-ironwood` | Ironwood feature branch, merged into `stable-auz` and deleted upstream |

**Do not confuse:** `stable-auz` (formerly `chore/add-ironwood`) is a **library** branch. Multi-wallet lives on **pendrake-watch** `feat/multi-wallet` and only *depends on* the Ironwood zingolib branch via `Cargo.toml` git deps (`zingolib` / `pepper-sync`).

---

## Summary

Brought Pendrake Watch through a full **Ironwood** path: dependency upgrade onto `chore/add-ironwood`, daemon wire types, balance/notes/tx mapping, UFVK identity, and frontend pools/totals. Fixed local Ubuntu/Tauri build issues, optional **custom lightwalletd at onboarding**, and Notes badges/filters for the new pool.

On **`feat/multi-wallet`**, added **multi-wallet** support: each UFVK under `wallets/<id>/`, sidebar switch / add / remove, on-demand tip-follow sync, soft refresh after switch, and correct idle vs syncing UI.

---

## 1. Ironwood protocol & dependencies

- Pointed `zingolib` / `pepper-sync` at **`chore/add-ironwood`** (not `stable-auz`)
- Workspace pins for `zcash_protocol`, `zcash_primitives`, `zcash_client_backend`, related crates
- `[patch.crates-io]` for `lightwallet-protocol` (+ `rebuild-proto`) so compact-block / tree fields include Ironwood
- Resolved dual `zcash_primitives` / `HashSer` conflicts
- Confirmed local LWD (Zebra + lightwalletd) serves `ironwoodTree` / `ironwoodActions`

---

## 2. Daemon wire protocol (`pendrake-ipc`)

- `Pool::Ironwood`
- `Balance.ironwood: Option<PoolBalance>`
- Multi-wallet types: `WalletSummary`, `SelectWalletArgs`, `SyncWalletArgs`
- `WalletState.wallet_id` for the active account under `wallets/<id>/`
- `SyncStatus.last_synced_at` (optional)

---

## 3. Core wallet service (`pendrake-core`)

### Ironwood
- Import `IronwoodNote`
- **`map_balance`** — confirmed/total Ironwood
- **`collect_notes`** — `note_summaries::<IronwoodNote>` → `Pool::Ironwood`
- **`map_notes`** — received + outgoing Ironwood
- **`spent_value_by_tx` / `map_tx`** — Ironwood in net delta
- Sync progress: `SessionStarted`, `BatchScanStarted`, `RangeScanned`, `reconcile` count Ironwood outputs
- Tests helper `TransactionSummary` includes `ironwood_notes` / `outgoing_ironwood_notes`

### Multi-wallet (`feat/multi-wallet`)
- **`paths.rs`:** `wallets/<id>/`, `active_wallet_id`, `for_wallet()`, legacy migration, `list_wallet_ids()`
- **`listWallets` / `selectWallet` / `syncWallet`** IPC methods
- Import writes a new dir without wiping other accounts
- Remove deletes **active** wallet only; GUI selects the next or returns to onboarding
- **No auto-sync** on load/import/unlock — tip-follow only via `syncWallet`
- `wallet_state()` exposes `wallet_id`

---

## 4. UFVK identity (`ufvk.rs`)

- Orchard FVK also reports **Ironwood** (shared viewing key, no separate typecode)
- Tests assert Orchard + Ironwood + Sapling membership

---

## 5. Frontend — pools & totals

| File | Change |
|------|--------|
| `src/lib/ipc.ts` | `Pool` + `Balance.ironwood`; multi-wallet helpers |
| `src/lib/format.ts` | `totalConfirmed` includes Ironwood; idle ≠ synced; `syncLabel` |
| `src/lib/pools.ts` | `POOLS` order includes Ironwood |
| `src/routes/pools.tsx` | Ironwood card in `POOL_META` |
| `src/lib/notes.ts` | Filter + `matchesFilter` for Ironwood |

Home total, Pools page, and note math all treat Ironwood as a first-class pool.

---

## 6. Notes UI polish

- **`notes.css`:** `.note-badge--ironwood` + `.pool-dot--ironwood` (darker orange/red mix)
- **`notes.tsx`:** Ironwood filter chip; Ironwood summary card; responsive 5-column summary grid
- Pool column uses badge styling instead of plain text for Ironwood

---

## 7. Onboarding — custom LWD after birthday

- Indexer step available on **mainnet** as well as regtest (after identity / birthdate)
- Import uses `draft.indexerUri.trim() || DEFAULT_INDEXER` (no mainnet hard-skip)
- Fixed broken ternary syntax in `onboarding.tsx`
- Fixed unused `network` param in `onboardingSteps` (`_network` / always include indexer)

---

## 8. Multi-wallet UI (`feat/multi-wallet`)

| File | Change |
|------|--------|
| `src-tauri/src/lib.rs` | `list_wallets`, `select_wallet`, `sync_wallet` commands |
| `src/lib/ipc.ts` | `listWallets`, `selectWallet`, `syncWallet`, `WalletSummary`, `walletId` |
| `src/components/app/app-shell.tsx` | Wallet card switcher; **Add wallet…** / **Remove**; full-width menu; soft refresh; AlertDialog confirm |
| `src/routes/onboarding.tsx` | `mode=add` — import without wipe; Cancel → dashboard |
| `src/router.tsx` | `validateSearch` for `mode=add` |
| `src/routes/app-layout.tsx` | No-wallet / locked guards; no flash while redirecting |
| `src/hooks/use-wallet-data.ts` | `reloadWalletData()`, clear snapshot cache on switch |

**Behavior**
- Each account: data dir `wallets/<fingerprint>/` (+ `active_wallet_id`)
- Switch updates active id and reloads data **without** full page reload
- Add opens onboarding with existing wallets preserved
- Remove only the active account (confirm dialog)

---

## 9. Manual sync UX

| File | Change |
|------|--------|
| `src/components/app/sync-status.tsx` | Clickable **Sync** / **Retry sync** → `syncWallet()` |
| `src/lib/format.ts` | Idle with no tip ≠ synced; `syncLabel` → “Not synced” not “Syncing… 0%” |
| `src/routes/dashboard.tsx` | Hero pill / chart spinner only while a round is in flight |

Inactive or never-synced wallets stay **Not synced** until the user starts tip-follow.

