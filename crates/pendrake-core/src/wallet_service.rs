//! The wallet service: sole owner of every ekdromos wallet file.
//!
//! Every Wallet on disk is opened and given its own sync loop (docs/adr/0012):
//! plaintext ones at load, encrypted ones the moment the Passphrase arrives, and a
//! freshly imported one straight away. Nothing waits for a start command. Each
//! loop is driven by pepper-sync's event stream: every scanned batch advances that
//! Wallet's progress snapshot and each discovered transaction feeds the
//! [`Notifier`] and a pushed event tagged with the Wallet's id, so the GUI sees
//! progress and history update as blocks land rather than on a poll timer.
//!
//! The Selected Wallet is a pointer on disk (`selected_wallet_id`) and nothing
//! more: it decides which Wallet the reads and the Settings methods address, and
//! never which Wallets sync.

use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};
use std::ops::Range;
use std::sync::atomic::{AtomicBool, AtomicU64, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use anyhow::{anyhow, Result};
use pendrake_ipc::{
    AddressKind, AddressPreview, AddressRevision, Balance, BatchPhase, BatchProgress, BatchSummary,
    BatchTiming, Call, CommitBreakdown, ExportUfvkArgs, GetTransactionArgs, ImportType,
    ImportUfvkArgs, Network, NewAddressArgs, Note, NoteDirection, NoteStatus, ParseUfvkArgs,
    ParseUfvkResult, Pool, PoolBalance, PoolCount, PricePoint, PriceSpot, RemoveArgs, RescanArgs,
    RestartSyncArgs, SelectWalletArgs, SendKind, SetAddressLabelArgs, SetDiscreetArgs,
    SetFiatEnabledArgs, SetIndexerArgs, SetNotificationsArgs, SetWalletLabelArgs, SyncEvent,
    SyncFault, SyncPhase, SyncState, SyncStatus, Tx, TxInput, TxKind, TxStatus, UfvkNetwork,
    UnlockArgs, VerifyPassphraseArgs, ViewMode, WalletAddress, WalletNote, WalletState,
    WalletSummary,
};
use tokio::sync::broadcast::{self, error::RecvError};
use tokio::sync::{Mutex, Notify, RwLock};

use pepper_sync::config::{
    PerformanceLevel, SyncConfig, TransparentAddressDiscovery, UnrecognizedBundlePolicy,
};
use pepper_sync::events::{ScanTiming, SequencedSyncEvent, SyncEvent as LibSyncEvent};
use zcash_keys::keys::UnifiedFullViewingKey;
use zcash_primitives::transaction::TxId;
use zcash_protocol::consensus::{BlockHeight, NetworkUpgrade, Parameters};
use zcash_protocol::value::Zatoshis;

use ekdromos::config::REGTEST_NETWORK;
use ekdromos::config::{Birthday, ChainType, WalletConfig, DEFAULT_INDEXER_URI};
use ekdromos::data::PollReport;
use ekdromos::lightclient::store::FileStore;
use ekdromos::lightclient::{Encryption, LightClient, Unlock};
use ekdromos::wallet::balance::AccountBalance;
use ekdromos::wallet::encryption::EncryptionConfig;
use ekdromos::wallet::error::KeyError;
use ekdromos::wallet::keys::unified::{
    default_encoding, encode_unified_address, ReceiverSelection, Revision, WalletUnifiedAddressId,
};
use ekdromos::wallet::output::SpendStatus;
use ekdromos::wallet::summary::data::{
    Scope, SendType, TransactionKind, TransactionSummaries, TransactionSummary, WalletPool,
};
use ekdromos::wallet::WalletSettings;
use pepper_sync::keys::transparent::{encode_address, TransparentScope};
use pepper_sync::wallet::{
    IronwoodNote, NoteInterface, OrchardNote, OutputInterface, SaplingNote, TransparentCoin,
    WalletTransaction,
};
use zeroize::Zeroizing;
use zip32::AccountId;

use crate::addresses::{address_id, row as address_row, tally, tex_encoding, Receipt};
use crate::birthday::resolve_birthday;
use crate::notify::Notifier;
use crate::notify_policy::{Disposition, NotificationPolicy};
use crate::paths::{AddressMeta, Meta, Paths, Settings};
use crate::price::{today, PriceCache, PriceFetcher};
use crate::ufvk::{parse_ufvk, UfvkError};

/// Gap between sync rounds once a round has finished cleanly. Kept short so a
/// newly mined transaction is picked up within roughly this window.
const IDLE_INTERVAL: Duration = Duration::from_secs(2);
/// How often the price loop refreshes the spot while fiat is enabled (AUZ-83). Balanced
/// against provider rate limits; daily history is fetched at most once per UTC day.
const SPOT_INTERVAL: Duration = Duration::from_secs(600);
/// A spot older than this is shown greyed with an "updated Xh ago" marker.
const SPOT_STALE_AFTER: Duration = Duration::from_secs(3600);
/// Reconnect backoff bounds after a failed round.
const BACKOFF_MIN: Duration = Duration::from_secs(3);
const BACKOFF_MAX: Duration = Duration::from_secs(120);
/// How often to check the background sync task for completion. The event stream
/// drives progress, so this only watches for the round finishing.
const POLL_INTERVAL: Duration = Duration::from_secs(1);
/// How often to push a coalesced progress snapshot. A fast scan emits batch
/// lifecycle events far quicker than the GUI can paint, so the snapshot is
/// rate-limited to this cadence. Discrete events (batch done, transactions) still
/// go out immediately.
const PROGRESS_FLUSH: Duration = Duration::from_millis(120);
/// Committed batches kept for the measured throughput windows.
const TIMING_WINDOW: usize = 12;
/// Fan-out buffer for pushed events. Sized so a briefly-stalled IPC client lags
/// rather than blocks the sync loops.
const EVENT_CAPACITY: usize = 256;
/// How long to wait on the GetLightdInfo probe when changing the Indexer, before
/// treating a candidate server as unreachable.
const INDEXER_PROBE_TIMEOUT: Duration = Duration::from_secs(15);
/// How long a getNotes request waits on the wallet lock before serving the cached
/// list. pepper-sync can hold the write lock for long stretches mid-round (on
/// regtest the striped chain mines constantly, so a round is nearly always live),
/// and the GUI invoke has no timeout of its own; this bound is what keeps the
/// Notes view painting instead of showing skeletons forever. Two seconds spans a
/// couple of POLL_INTERVAL ticks: the RwLock is fair, so a queued read normally
/// lands between writer critical sections well inside it.
const NOTES_READ_TIMEOUT: Duration = Duration::from_secs(2);

/// Delay after a failed passphrase check, doubling per consecutive failure up to
/// the cap. The check itself is a constant-time compare against the held
/// passphrase, so without this a local peer could guess at socket speed.
const VERIFY_DELAY_BASE: Duration = Duration::from_millis(250);
const VERIFY_DELAY_MAX: Duration = Duration::from_secs(5);

pub struct WalletService {
    paths: Paths,
    notifier: Arc<dyn Notifier>,
    /// Every Wallet found on disk or imported this run, keyed by id (the UFVK
    /// fingerprint). Open ones sync; encrypted ones wait here for the Passphrase.
    wallets: RwLock<HashMap<String, Arc<LoadedWallet>>>,
    /// Pushed to every subscribed IPC connection as the Wallets scan.
    events: broadcast::Sender<SyncEvent>,
    /// Whether Discreet mode is on, mirroring the app-wide `Settings::discreet` for
    /// the hot notify path. Global across wallets, so switching wallets never flips
    /// it. While true, new-transaction notifications carry no amount or direction
    /// (docs/adr/0009).
    discreet: AtomicBool,
    /// Reconciled spot + daily series, served to the GUI and persisted to
    /// `price_cache.json`. Seeded from the bundled pre-2020 tail on load.
    price_cache: RwLock<PriceCache>,
    /// Wakes the price loop to fetch immediately, used when the user enables fiat so the
    /// first value lands without waiting out the interval.
    price_restart: Notify,
    /// Indexer hosts whose outage has already been notified this episode. Several
    /// Wallets often share one Indexer, so the alert is deduplicated per host rather
    /// than raised once per Wallet. A host leaves the set when any Wallet on it gets
    /// a round through, or when a Wallet is pointed at it afresh.
    unreachable_notified: std::sync::Mutex<HashSet<String>>,
    /// The GUI session lock. True means a fresh GUI session must re-authenticate
    /// before the daemon answers wallet reads, independent of whether the Wallets
    /// are open: their clients and sync loops keep running while locked, so
    /// background notifications survive a Sign Out or a GUI quit (docs/adr/0003).
    /// Cleared only by a verified `unlock`; armed at startup when an encrypted
    /// Wallet exists, by `lock`, and when the last GUI subscriber leaves.
    session_locked: AtomicBool,
    /// Whether any Wallet on disk is encrypted. Plaintext (legacy) wallets have no
    /// passphrase to verify, so a store holding only those is never session-locked.
    encrypted: AtomicBool,
    /// Live GUI event subscribers. The lock re-arms when this falls to zero, so
    /// quitting the app (the last subscriber drops) relocks without stopping sync.
    subscribers: AtomicUsize,
    /// The global passphrase for the session, held in memory once a wallet is
    /// imported or unlocked. It opens every Wallet (docs/adr/0011). Remove keeps
    /// it so a later Add wallet skips Set Password; Start over drops it
    /// (docs/adr/0004). Never persisted.
    session_passphrase: Mutex<Option<Zeroizing<String>>>,
    /// Consecutive failed passphrase checks. Held across the failure delay, so
    /// checks run one at a time and guesses cannot be parallelized.
    verify_failures: Mutex<u32>,
    /// Armed by `run` so a `shutdown` IPC request can wake the host process.
    /// Taken on first use; subsequent calls are no-ops.
    shutdown_tx: std::sync::Mutex<Option<std::sync::mpsc::Sender<()>>>,
}

/// One Wallet the daemon knows about: its metadata, its engine once opened, its
/// own sync loop state and the read caches the GUI is served from. `client` is
/// `None` while an encrypted Wallet waits for the Passphrase, and stays `None`
/// when the file could not be opened (Unavailable).
pub(crate) struct LoadedWallet {
    id: String,
    paths: Paths,
    client: Mutex<Option<LightClient>>,
    meta: RwLock<Meta>,
    sync: RwLock<SyncStatus>,
    /// Why the wallet file could not be opened, when it could not. The Wallet stays
    /// listed with its last known balance so the user can see it and Remove it.
    unavailable: RwLock<Option<String>>,
    /// Cached wallet reads served to clients without touching the `client` lock,
    /// so queries never queue behind the sync loop or a commit's wallet write-lock.
    /// Refreshed at low-contention points and kept live on transaction discovery.
    txs: RwLock<Vec<Tx>>,
    balance: RwLock<Option<Balance>>,
    addresses: RwLock<Vec<WalletAddress>>,
    /// The last successfully built notes list, served when the wallet lock can't
    /// be taken within NOTES_READ_TIMEOUT (see `collect_notes`). Warmed by
    /// `refresh_snapshot`.
    notes: RwLock<Vec<WalletNote>>,
    /// The notification policy (ADR-0006): the seen-set, the silent Initial scan,
    /// and the one-time "scan finished" crossing.
    notify: NotificationPolicy,
    /// Once-per-episode latch for the "Wrong chain detected" notification
    /// (docs/adr/0010): the loop re-emits the error every backoff round, the user
    /// hears about it once. Cleared when a round succeeds or the Indexer changes.
    wrong_chain_notified: AtomicBool,
    /// Whether transaction and scan-complete toasts fire, mirroring
    /// `Meta::notifications_enabled` for the hot notify path. Toggled from Settings.
    /// The "Indexer unreachable" alert ignores this.
    notifications_enabled: AtomicBool,
    /// Whether fiat price display is enabled, mirroring `Meta::fiat_enabled`. Any
    /// Wallet with it on keeps the price loop awake (docs/adr/0008).
    fiat_enabled: AtomicBool,
    /// Bumped when the Wallet is removed or re-imported so its sync loop retires.
    generation: AtomicU64,
    /// Wakes the sync loop out of its idle/backoff wait to start a fresh round at
    /// once. Used when the Indexer changes, so the switch takes effect immediately
    /// instead of after the current wait elapses.
    restart: Notify,
    /// Set by `rescanWallet` and consumed by the next round, which then clears the
    /// scanned history and starts from the Birthday instead of resuming.
    rescan_pending: AtomicBool,
}

impl LoadedWallet {
    fn new(id: String, paths: Paths, meta: Meta) -> Self {
        let notify = NotificationPolicy::load(paths.notified_file.clone());
        Self {
            id,
            paths,
            client: Mutex::new(None),
            sync: RwLock::new(SyncStatus::default()),
            unavailable: RwLock::new(None),
            txs: RwLock::new(Vec::new()),
            balance: RwLock::new(None),
            addresses: RwLock::new(Vec::new()),
            notes: RwLock::new(Vec::new()),
            notify,
            wrong_chain_notified: AtomicBool::new(false),
            notifications_enabled: AtomicBool::new(meta.notifications_enabled),
            fiat_enabled: AtomicBool::new(meta.fiat_enabled),
            generation: AtomicU64::new(0),
            restart: Notify::new(),
            rescan_pending: AtomicBool::new(false),
            meta: RwLock::new(meta),
        }
    }

    /// Open the wallet file on disk. `unlock` carries the Passphrase for an
    /// encrypted file and is `Plaintext` for a legacy plaintext one. The client
    /// saves scanned data itself as sync advances, so a restart resumes from the
    /// saved height instead of rescanning from birthday.
    async fn open(&self, unlock: Unlock) -> Result<()> {
        self.paths.migrate_wallet_file()?;
        let (chain, uri) = {
            let meta = self.meta.read().await;
            (chain_of(meta.network), parse_indexer_uri(&meta.indexer_uri))
        };
        let client =
            LightClient::open(FileStore::new(self.paths.wallet_file()), chain, uri, unlock)
                .await
                .map_err(|e| anyhow!("{e:?}"))?;
        *self.client.lock().await = Some(client);
        Ok(())
    }

    async fn is_open(&self) -> bool {
        self.client.lock().await.is_some()
    }

    /// End this Wallet's sync loop and drop its engine. Called before the entry
    /// leaves the registry (Remove, Start over, a re-import of the same key).
    /// Returns once sync stopped and the last save landed: the callers wipe the
    /// wallet directory next, and a save after that would write the file back.
    async fn retire(&self) {
        self.generation.fetch_add(1, Ordering::SeqCst);
        let client = self.client.lock().await.take();
        if let Some(client) = client {
            let _ = client.close().await;
        }
    }

    /// The name the user sees: the custom label, else the fingerprint's first
    /// eight characters, else the id's.
    async fn label(&self) -> String {
        let meta = self.meta.read().await;
        display_label(&meta, &self.id)
    }

    /// The import-pinned Initial-scan boundary N (ADR-0006). A legacy wallet predating
    /// the pin has no target, so N = 0 and the wallet reads as always live.
    async fn scan_target(&self) -> u32 {
        self.meta.read().await.scan_target_height
    }

    async fn set_sync(&self, f: impl FnOnce(&mut SyncStatus)) {
        let mut guard = self.sync.write().await;
        f(&mut guard);
    }
}

fn display_label(meta: &Meta, id: &str) -> String {
    meta.label
        .as_ref()
        .map(|s| s.trim())
        .filter(|s| !s.is_empty())
        .map(|s| s.to_string())
        .or_else(|| {
            meta.fingerprint
                .as_ref()
                .map(|f| f.chars().take(8).collect::<String>())
        })
        .unwrap_or_else(|| id.chars().take(8).collect())
}

/// The saved Indexer URI, or the library default when it doesn't parse.
fn parse_indexer_uri(saved: &str) -> http::Uri {
    saved
        .parse()
        .unwrap_or_else(|_| DEFAULT_INDEXER_URI.parse().expect("valid default uri"))
}

/// The host part of an Indexer URI, the key the unreachable alert dedupes on.
fn indexer_host(indexer_uri: &str) -> Option<String> {
    indexer_uri
        .parse::<http::Uri>()
        .ok()
        .and_then(|u| u.host().map(str::to_owned))
}

/// One in-flight scan range, walked through its lifecycle by the batch events.
struct Batch {
    range: Range<u32>,
    priority: String,
    outputs: u64,
    phase: BatchPhase,
    /// When the current phase began: as an `Instant` for elapsed math, and as
    /// epoch millis so the GUI can animate the bar against the same clock.
    phase_since: Instant,
    phase_started_ms: u64,
    /// How long the batch waited behind the commit stage, captured on commit.
    waited: Duration,
}

/// The whole round folded from the event stream: the overall tally, the active
/// batches, and the measured throughput windows the example computes its
/// estimates from. Ported from `sync_events.rs`'s `View`, minus terminal drawing.
#[derive(Default)]
struct RoundView {
    scanned_outputs: u64,
    total_outputs: u64,
    synced_height: u32,
    chain_tip: u32,
    in_flight: Vec<Batch>,
    /// Recent committed batches as (outputs, timing), for the scan/commit rates.
    timing_log: VecDeque<(u64, ScanTiming)>,
    /// Recent commits as (time, cumulative outputs), for the overall ETA rate.
    aggregate_log: VecDeque<(Instant, u64)>,
}

impl RoundView {
    fn percent(&self) -> u8 {
        if self.total_outputs == 0 {
            return 0;
        }
        let frac = self.scanned_outputs as f64 / self.total_outputs as f64 * 100.0;
        frac.clamp(0.0, 100.0).round() as u8
    }

    /// The overall phase label, taken from the furthest-along active batch so the
    /// headline reflects commit pressure when scanning has run ahead.
    fn phase(&self) -> Option<SyncPhase> {
        if self.in_flight.is_empty() {
            return None;
        }
        let committing = self
            .in_flight
            .iter()
            .any(|b| matches!(b.phase, BatchPhase::Committing));
        Some(if committing {
            SyncPhase::Committing
        } else {
            SyncPhase::Scanning
        })
    }

    /// Outputs per second over the timing window for a phase's duration.
    fn rate(&self, phase: impl Fn(&ScanTiming) -> Duration) -> Option<f64> {
        let outputs: u64 = self.timing_log.iter().map(|(o, _)| o).sum();
        let seconds: f64 = self
            .timing_log
            .iter()
            .map(|(_, t)| phase(t).as_secs_f64())
            .sum();
        (seconds > 0.0 && outputs > 0).then(|| outputs as f64 / seconds)
    }

    fn scan_rate(&self) -> Option<f64> {
        self.rate(|t| t.fetch + t.decryption + t.tree)
    }

    fn commit_rate(&self) -> Option<f64> {
        self.rate(|t| t.commit.total())
    }

    /// The wall-clock rate at which scanned outputs accumulate, for the overall
    /// ETA. Immune to how the work parallelises or serialises.
    fn aggregate_rate(&self) -> Option<f64> {
        let (first_at, first_outputs) = self.aggregate_log.front()?;
        let (last_at, last_outputs) = self.aggregate_log.back()?;
        let span = last_at.duration_since(*first_at).as_secs_f64();
        (span > 0.5 && last_outputs > first_outputs)
            .then(|| (last_outputs - first_outputs) as f64 / span)
    }

    fn eta_seconds(&self) -> Option<u64> {
        let rate = self.aggregate_rate()?;
        if rate <= 0.0 || self.scanned_outputs >= self.total_outputs {
            return None;
        }
        let remaining = (self.total_outputs - self.scanned_outputs) as f64;
        Some((remaining / rate).ceil() as u64)
    }

    /// Estimated duration of a batch's active phase from measured throughput.
    fn expected_secs(&self, batch: &Batch) -> Option<f64> {
        let rate = match batch.phase {
            BatchPhase::Scanning => self.scan_rate(),
            BatchPhase::Committing => self.commit_rate(),
            BatchPhase::Waiting => return None,
        }?;
        (rate > 0.0 && batch.outputs > 0).then(|| batch.outputs as f64 / rate)
    }

    fn status(&self) -> SyncStatus {
        SyncStatus {
            state: SyncState::Syncing {
                phase: self.phase(),
                eta_seconds: self.eta_seconds(),
            },
            synced_height: self.synced_height,
            chain_tip: self.chain_tip.max(self.synced_height),
            percent: self.percent(),
            scanned_outputs: Some(self.scanned_outputs),
            total_outputs: Some(self.total_outputs),
            last_synced_at: None,
        }
    }

    fn batch_snapshot(&self) -> Vec<BatchProgress> {
        self.in_flight
            .iter()
            .map(|b| BatchProgress {
                id: range_id(&b.range),
                start: b.range.start,
                end: b.range.end,
                priority: b.priority.clone(),
                outputs: b.outputs,
                phase: b.phase,
                phase_started_at_ms: b.phase_started_ms,
                expected_secs: self.expected_secs(b),
            })
            .collect()
    }

    fn live_batch(&mut self, range: &Range<u32>) -> Option<&mut Batch> {
        self.in_flight.iter_mut().find(|b| b.range == *range)
    }
}

/// A failed sync round: the message the GUI shows, plus whether the cause was the
/// Indexer being unreachable. Only the connectivity case drives the "Change server"
/// CTA (AUZ-47), so the verdict travels with the error rather than being re-derived.
struct RoundError {
    message: String,
    unreachable: bool,
    /// The pre-round identity check found the Indexer on a different chain
    /// (docs/adr/0010). Only that guard sets it; mid-round pepper-sync failures
    /// never do.
    wrong_chain: bool,
}

impl From<anyhow::Error> for RoundError {
    fn from(e: anyhow::Error) -> Self {
        // Everything that reaches this path (no wallet, sync start, missing task) is a
        // local/state error, never a poll-time transport failure.
        Self {
            message: e.to_string(),
            unreachable: false,
            wrong_chain: false,
        }
    }
}

/// True when a sync failure is the Indexer being unreachable: a connection or
/// transport failure (`RequestFailed`), as opposed to a scan, consensus, bad-data,
/// or wallet error. Kept narrow so the "Change server" CTA never shows for a failure
/// that changing the server wouldn't fix.
fn is_unreachable<E: std::fmt::Debug + std::fmt::Display>(
    err: &pepper_sync::error::SyncError<E>,
) -> bool {
    use lightwallet_grpc_client::chain_router::SourceError;
    use pepper_sync::error::{ServerError, SyncError};
    matches!(
        err,
        SyncError::ServerError(ServerError::RequestFailed(
            SourceError::Timeout(_)
                | SourceError::Unavailable(_)
                | SourceError::Unsupported(_)
                | SourceError::Rejected(_)
                | SourceError::Interrupted(_)
                | SourceError::Other(_)
        ))
    )
}

/// What the Indexer reported when asked who it is: its tip, and the hash of the
/// block at the Wallet's anchor height (`None` when unanchored, or when the tip
/// doesn't cover that height).
struct ChainObservation {
    tip: u32,
    anchor_block_hash: Option<String>,
}

/// For a Wallet without an Anchor, how far the server tip may sit below the
/// Wallet's Initial-scan target before it reads as a swapped chain rather than
/// server lag. A genuinely lagging indexer trails by a handful of blocks; tonight's
/// incident trailed by 3.1M.
const WRONG_CHAIN_TIP_MARGIN: u32 = 100;

/// The chain-identity verdict for one observation (docs/adr/0010).
#[derive(Debug, PartialEq)]
enum ChainVerdict {
    Match,
    WrongChain {
        detail: String,
    },
    /// No Anchor recorded and no evidence of a swap: sync proceeds, and the loop
    /// adopts an Anchor after its next good round.
    Unanchored,
}

/// Pure verdict: does the observed chain carry the Wallet's Anchor? With no Anchor
/// (a wallet imported before ADR-0010), fall back to the tip heuristic: a tip far
/// below the Initial-scan target means the chain the Wallet synced is gone, not
/// that the server is catching up.
fn chain_verdict(
    anchor_height: u32,
    anchor_hash: Option<&str>,
    scan_target_height: u32,
    obs: &ChainObservation,
) -> ChainVerdict {
    let Some(expected) = anchor_hash else {
        return if obs.tip + WRONG_CHAIN_TIP_MARGIN < scan_target_height {
            ChainVerdict::WrongChain {
                detail: format!(
                    "the server's chain ends at block {}, far below the {} this Wallet synced",
                    obs.tip, scan_target_height
                ),
            }
        } else {
            ChainVerdict::Unanchored
        };
    };
    if obs.tip < anchor_height {
        return ChainVerdict::WrongChain {
            detail: format!(
                "the server's chain ends at block {}, below this Wallet's anchor at {}",
                obs.tip, anchor_height
            ),
        };
    }
    match obs.anchor_block_hash.as_deref() {
        Some(found) if found == expected => ChainVerdict::Match,
        Some(_) => ChainVerdict::WrongChain {
            detail: format!("block {anchor_height} doesn't match the one this Wallet synced"),
        },
        None => ChainVerdict::WrongChain {
            detail: format!("the server has no block at height {anchor_height}"),
        },
    }
}

/// Lower-hex of raw bytes, for block hashes. Recorded and verified through this
/// same fold, so the byte order is self-consistent whatever the server's convention.
fn hex_lower(bytes: &[u8]) -> String {
    use std::fmt::Write;
    let mut hex = String::with_capacity(bytes.len() * 2);
    for byte in bytes {
        let _ = write!(hex, "{byte:02x}");
    }
    hex
}

/// The chain tip the Indexer reports, via a real `GetLightdInfo` request. It also
/// serves as the reachability check: a plain HTTPS server accepts the connection but
/// can't answer this, so the gRPC call proves the endpoint is a Zcash indexer before
/// a Wallet points at it. The tip is pinned at import as the Initial-scan boundary N
/// (ADR-0006).
async fn indexer_tip(uri: &http::Uri) -> Result<u32> {
    use lightwallet_grpc_client::Indexer;
    let mut indexer = lightwallet_grpc_client::GrpcIndexer::new(uri.clone())
        .await
        .map_err(|e| anyhow!("could not connect to indexer: {e}"))?;
    let info = indexer
        .get_lightd_info(INDEXER_PROBE_TIMEOUT)
        .await
        .map_err(|e| indexer_probe_error(&e))?;
    Ok(info.block_height as u32)
}

/// Turn a GetLightdInfo probe failure into a message the user can act on, keeping the
/// tonic/OS internals out of the UI. The gRPC connection is lazy, so a bad address
/// surfaces here as a connect failure rather than at construction. Tell that apart from
/// an endpoint that answers but isn't an indexer. The raw error is logged for debugging.
fn indexer_probe_error<E: std::fmt::Display>(err: &E) -> anyhow::Error {
    let raw = err.to_string();
    tracing::debug!("indexer probe failed: {raw}");
    let lower = raw.to_lowercase();
    let unreachable = [
        "unavailable",
        "connect",
        "refused",
        "dns",
        "timed out",
        "timeout",
        "deadline",
    ]
    .iter()
    .any(|sig| lower.contains(sig));
    if unreachable {
        anyhow!("couldn't reach that server. Check the address and that the server is running.")
    } else {
        anyhow!("that server answered but isn't a Zcash indexer.")
    }
}

/// The hash of the block at `height` on the Indexer's chain, lower-hex. `Ok(None)`
/// means the server answered but has no such block: implementations disagree on the
/// status code for that (NotFound, OutOfRange, InvalidArgument, Unknown), so the
/// plausible ones all map to `None` and callers judge "chain too short" from the tip
/// first, never from these codes alone. Anything else is a real probe failure.
async fn fetch_block_hash(uri: &http::Uri, height: u32) -> Result<Option<String>> {
    use lightwallet_grpc_client::{lightwallet_protocol::BlockId, Indexer};
    use tonic::Code;
    let mut indexer = lightwallet_grpc_client::GrpcIndexer::new(uri.clone())
        .await
        .map_err(|e| anyhow!("could not connect to indexer: {e}"))?;
    let block_id = BlockId {
        height: u64::from(height),
        hash: vec![],
    };
    match indexer.get_block(block_id, INDEXER_PROBE_TIMEOUT).await {
        Ok(block) => Ok(Some(hex_lower(&block.hash))),
        Err(status)
            if matches!(
                status.code(),
                Code::NotFound | Code::OutOfRange | Code::InvalidArgument | Code::Unknown
            ) =>
        {
            tracing::debug!("get_block({height}) has no block: {status}");
            Ok(None)
        }
        Err(status) => Err(indexer_probe_error(&status)),
    }
}

/// One look at who the Indexer is: its tip, plus the block hash at the Wallet's
/// anchor height when there is one and the reported chain covers it. An `Err` is an
/// outage (the server didn't answer), never a chain verdict.
async fn observe_chain(uri: &http::Uri, anchor_height: Option<u32>) -> Result<ChainObservation> {
    let tip = indexer_tip(uri).await?;
    let anchor_block_hash = match anchor_height {
        Some(height) if tip >= height => fetch_block_hash(uri, height).await?,
        _ => None,
    };
    Ok(ChainObservation {
        tip,
        anchor_block_hash,
    })
}

/// Methods the daemon answers while the GUI session is locked: lifecycle, auth, and
/// the event subscription. Everything else (wallet reads, indexer changes) is refused
/// until `unlock`. An allowlist, so a newly added method defaults to gated.
impl WalletService {
    /// Arm the one-shot sender that wakes the host when `shutdown` is received.
    pub fn arm_shutdown(&self, tx: std::sync::mpsc::Sender<()>) {
        *self.shutdown_tx.lock().unwrap_or_else(|e| e.into_inner()) = Some(tx);
    }

    /// Build the service, registering every Wallet on disk. Plaintext ones open and
    /// start syncing here; encrypted ones wait for `unlock`.
    pub async fn load(paths: Paths, notifier: Arc<dyn Notifier>) -> Result<Arc<Self>> {
        paths.ensure_dirs()?;
        if let Err(e) = paths.migrate_legacy_if_needed() {
            tracing::warn!("legacy wallet migration failed: {e:#}");
        }
        let (events, _) = broadcast::channel(EVENT_CAPACITY);
        let mut price_cache = PriceCache::load(&paths.price_cache_file);
        price_cache.seed_tail();
        let service = Arc::new(Self {
            notifier,
            wallets: RwLock::new(HashMap::new()),
            events,
            discreet: AtomicBool::new(false),
            price_cache: RwLock::new(price_cache),
            price_restart: Notify::new(),
            unreachable_notified: std::sync::Mutex::new(HashSet::new()),
            session_locked: AtomicBool::new(false),
            encrypted: AtomicBool::new(false),
            subscribers: AtomicUsize::new(0),
            session_passphrase: Mutex::new(None),
            verify_failures: Mutex::new(0),
            shutdown_tx: std::sync::Mutex::new(None),
            paths,
        });

        let mut selected = service.paths.read_selected_id()?;
        let mut wallets = HashMap::new();
        for id in service.paths.list_wallet_ids()? {
            let scoped = service.paths.for_wallet(&id);
            let Some(meta) = Meta::load(&scoped.meta_file)? else {
                continue;
            };
            wallets.insert(id.clone(), Arc::new(LoadedWallet::new(id, scoped, meta)));
        }
        // A missing or dangling pointer settles on the first Wallet, so the GUI
        // never opens on nothing while Wallets exist.
        if selected
            .as_deref()
            .is_none_or(|id| !wallets.contains_key(id))
        {
            let mut ids: Vec<&String> = wallets.keys().collect();
            ids.sort();
            selected = ids.first().map(|id| id.to_string());
            match &selected {
                Some(id) => service.paths.write_selected_id(id)?,
                None => service.paths.clear_selected_id()?,
            }
        }

        // Discreet mode is app-wide (docs/adr/0009). Seed it from the shared
        // settings file, falling back once to the selected wallet's legacy per-wallet
        // flag so an existing user's choice carries over to the global setting.
        let settings_file = &service.paths.settings_file;
        let had_settings = settings_file.exists();
        let discreet = if had_settings {
            Settings::load(settings_file)?.discreet
        } else {
            match &selected {
                Some(id) => wallets[id].meta.read().await.discreet,
                None => false,
            }
        };
        service.discreet.store(discreet, Ordering::SeqCst);
        if !had_settings && discreet {
            Settings { discreet }.save(settings_file)?;
        }

        let mut any_encrypted = false;
        for wallet in wallets.values() {
            if wallet.meta.read().await.encrypted {
                any_encrypted = true;
                continue;
            }
            match wallet.open(Unlock::Plaintext).await {
                Ok(()) => {
                    tracing::info!(id = %wallet.id, "loaded plaintext wallet from disk");
                    // Prime the read cache before the sync loop starts contending
                    // for the wallet, so the GUI's opening queries are instant.
                    service.refresh_snapshot(wallet).await;
                    service.spawn_sync_loop(wallet);
                }
                Err(e) => {
                    tracing::warn!(id = %wallet.id, "wallet load failed: {e}");
                    *wallet.unavailable.write().await = Some(e.to_string());
                }
            }
        }
        *service.wallets.write().await = wallets;
        // An encrypted store starts the session locked: the metas are held but no
        // encrypted client opens until the GUI sends the Passphrase via `unlock`.
        service.encrypted.store(any_encrypted, Ordering::SeqCst);
        if any_encrypted {
            tracing::info!("encrypted wallets on disk, waiting for unlock");
            service.session_locked.store(true, Ordering::SeqCst);
        }
        service.spawn_price_loop();
        Ok(service)
    }

    async fn wallet(&self, id: &str) -> Result<Arc<LoadedWallet>> {
        self.wallets
            .read()
            .await
            .get(id)
            .cloned()
            .ok_or_else(|| anyhow!("no wallet with id {id}"))
    }

    /// The Selected Wallet, if the pointer names one the registry holds.
    async fn selected(&self) -> Option<Arc<LoadedWallet>> {
        let id = self.paths.read_selected_id().ok().flatten()?;
        self.wallets.read().await.get(&id).cloned()
    }

    async fn selected_or_err(&self) -> Result<Arc<LoadedWallet>> {
        self.selected()
            .await
            .ok_or_else(|| anyhow!("no wallet selected"))
    }

    /// Every registered Wallet, in id order.
    async fn all_wallets(&self) -> Vec<Arc<LoadedWallet>> {
        let guard = self.wallets.read().await;
        let mut wallets: Vec<_> = guard.values().cloned().collect();
        wallets.sort_by(|a, b| a.id.cmp(&b.id));
        wallets
    }

    pub async fn list_wallets(&self) -> Result<Vec<WalletSummary>> {
        let selected = self.paths.read_selected_id()?;
        let mut out = Vec::new();
        for wallet in self.all_wallets().await {
            let meta = wallet.meta.read().await;
            let sync = if wallet.is_open().await {
                Some(wallet.sync.read().await.clone())
            } else {
                None
            };
            out.push(WalletSummary {
                id: wallet.id.clone(),
                label: display_label(&meta, &wallet.id),
                fingerprint: meta.fingerprint.clone(),
                network: meta.network,
                birthday_height: meta.birthday_height,
                selected: selected.as_deref() == Some(wallet.id.as_str()),
                last_balance: meta.last_balance.map(|b| b.to_string()),
                sync,
                unavailable: wallet.unavailable.read().await.clone(),
                notifications_enabled: meta.notifications_enabled,
                indexer_uri: meta.indexer_uri.clone(),
            });
        }
        Ok(out)
    }

    /// Change the Selected Wallet. Every Wallet is already open under the held
    /// Passphrase (docs/adr/0011), so this moves the pointer and nothing else: no
    /// engine is loaded or dropped and no sync loop starts or stops.
    pub async fn select_wallet(&self, id: &str) -> Result<WalletState> {
        self.wallet(id).await?;
        self.paths.write_selected_id(id)?;
        Ok(self.wallet_state().await)
    }

    pub async fn handle(self: &Arc<Self>, call: Call) -> Result<serde_json::Value> {
        use serde_json::to_value;
        // While the GUI session is locked the daemon answers only lifecycle and auth
        // methods. Wallet reads are refused, so a locked screen (or any other peer on
        // the socket) can't see balances or history while the session key is still
        // held for background sync.
        if self.session_locked.load(Ordering::SeqCst) && !call.allowed_while_locked() {
            return Err(anyhow!("wallet is locked"));
        }
        match call {
            Call::GetWalletState => Ok(to_value(self.wallet_state().await)?),
            Call::GetSyncStatus => {
                let status = match self.selected().await {
                    Some(w) => w.sync.read().await.clone(),
                    None => SyncStatus::default(),
                };
                Ok(to_value(status)?)
            }
            Call::SetWalletLabel(SetWalletLabelArgs { id, label }) => {
                Ok(to_value(self.set_wallet_label(&id, &label).await?)?)
            }
            Call::ListWallets => Ok(to_value(self.list_wallets().await?)?),
            Call::SelectWallet(SelectWalletArgs { id }) => {
                Ok(to_value(self.select_wallet(&id).await?)?)
            }
            // Wallet reads are served from the Selected Wallet's snapshot cache,
            // never its `client` lock, so they don't queue behind the sync loop.
            Call::GetBalance => {
                let balance = match self.selected().await {
                    Some(w) => w.balance.read().await.clone().unwrap_or_default(),
                    None => Balance::default(),
                };
                Ok(to_value(balance)?)
            }
            Call::GetTransactions => {
                let txs = match self.selected().await {
                    Some(w) => w.txs.read().await.clone(),
                    None => Vec::new(),
                };
                Ok(to_value(txs)?)
            }
            Call::GetNotes => {
                let notes = match self.selected().await {
                    Some(w) => self.collect_notes(&w).await,
                    None => Vec::new(),
                };
                Ok(to_value(notes)?)
            }
            Call::PreviewAddress => Ok(to_value(self.preview_address().await?)?),
            Call::NewAddress(args) => Ok(to_value(self.new_address(args).await?)?),
            Call::SetAddressLabel(SetAddressLabelArgs { id, label }) => {
                Ok(to_value(self.set_address_label(&id, &label).await?)?)
            }
            Call::GetAddresses => {
                let addresses = match self.selected().await {
                    Some(w) => w.addresses.read().await.clone(),
                    None => Vec::new(),
                };
                Ok(to_value(addresses)?)
            }
            Call::GetTransaction(GetTransactionArgs { txid }) => {
                let found = match self.selected().await {
                    Some(w) => w
                        .txs
                        .read()
                        .await
                        .iter()
                        .find(|tx| tx.txid == txid)
                        .cloned(),
                    None => None,
                };
                Ok(to_value(found)?)
            }
            Call::ParseUfvk(ParseUfvkArgs { ufvk }) => Ok(to_value(parse_ufvk_result(&ufvk))?),
            Call::ImportUfvk(args) => Ok(to_value(self.import_ufvk(args).await?)?),
            Call::SetIndexer(SetIndexerArgs { indexer_uri }) => {
                Ok(to_value(self.set_indexer(indexer_uri).await?)?)
            }
            Call::SetNotifications(SetNotificationsArgs { enabled, id }) => Ok(to_value(
                self.set_notifications(enabled, id.as_deref()).await?,
            )?),
            Call::ExportUfvk(ExportUfvkArgs { id, passphrase }) => {
                let passphrase = Zeroizing::new(passphrase);
                Ok(to_value(self.export_ufvk(&id, &passphrase).await?)?)
            }
            Call::RescanWallet(RescanArgs { id }) => Ok(to_value(self.rescan(&id).await?)?),
            Call::RestartSync(RestartSyncArgs { id }) => {
                Ok(to_value(self.restart_sync(id.as_deref()).await?)?)
            }
            Call::SetFiatEnabled(SetFiatEnabledArgs { enabled }) => {
                Ok(to_value(self.set_fiat_enabled(enabled).await?)?)
            }
            Call::SetDiscreet(SetDiscreetArgs { enabled }) => {
                Ok(to_value(self.set_discreet(enabled).await?)?)
            }
            Call::GetSpotPrice => Ok(to_value(self.spot_price().await)?),
            Call::GetPriceHistory => Ok(to_value(self.price_history().await)?),
            Call::Unlock(UnlockArgs { passphrase }) => {
                Ok(to_value(self.unlock(Zeroizing::new(passphrase)).await?)?)
            }
            Call::Lock => {
                self.lock_session();
                Ok(serde_json::Value::Null)
            }
            Call::VerifyPassphrase(VerifyPassphraseArgs { passphrase }) => {
                let passphrase = Zeroizing::new(passphrase);
                Ok(to_value(self.verify_passphrase(&passphrase).await)?)
            }
            Call::RemoveWallet(RemoveArgs { id, select }) => {
                Ok(to_value(self.remove(&id, select.as_deref()).await?)?)
            }
            Call::StartOver => {
                self.start_over().await?;
                Ok(serde_json::Value::Null)
            }
            // The push stream is wired up by the IPC layer, so the service just acks.
            Call::SubscribeEvents => Ok(serde_json::Value::Null),
            Call::Shutdown => {
                if let Ok(mut guard) = self.shutdown_tx.lock() {
                    if let Some(tx) = guard.take() {
                        let _ = tx.send(());
                    }
                }
                Ok(serde_json::Value::Null)
            }
        }
    }

    /// A receiver for the pushed sync-event stream, one per subscribed connection.
    pub fn subscribe(&self) -> broadcast::Receiver<SyncEvent> {
        self.events.subscribe()
    }

    async fn wallet_state(&self) -> WalletState {
        let locked = self.session_locked.load(Ordering::SeqCst);
        let session_held = self.session_passphrase.lock().await.is_some();
        match self.selected().await {
            Some(w) => {
                let m = w.meta.read().await;
                WalletState {
                    exists: true,
                    locked,
                    session_held,
                    wallet_id: Some(w.id.clone()),
                    label: m.label.clone(),
                    fingerprint: m.fingerprint.clone(),
                    import_type: m.import_type,
                    view_mode: m.view_mode,
                    network: m.network,
                    birthday_height: m.birthday_height,
                    indexer_uri: m.indexer_uri.clone(),
                    notifications_enabled: m.notifications_enabled,
                    fiat_enabled: m.fiat_enabled,
                    discreet: self.discreet.load(Ordering::SeqCst),
                    unavailable: w.unavailable.read().await.clone(),
                }
            }
            None => WalletState {
                exists: false,
                locked: false,
                session_held,
                wallet_id: None,
                label: None,
                fingerprint: None,
                import_type: ImportType::Ufvk,
                view_mode: ViewMode::Full,
                network: Network::Mainnet,
                birthday_height: 0,
                indexer_uri: String::new(),
                notifications_enabled: true,
                fiat_enabled: false,
                discreet: self.discreet.load(Ordering::SeqCst),
                unavailable: None,
            },
        }
    }

    /// Enumerate every received output the Wallet controls, across pools, with its
    /// spend state resolved. Served live off the wallet when its lock frees within
    /// NOTES_READ_TIMEOUT, and from the last-built list otherwise: mid-round
    /// pepper-sync holds the write lock for long stretches, and the GUI request
    /// landing here has no timeout of its own, so an unbounded wait paints as
    /// skeletons forever. Returns empty when the wallet is not open. Note `idx` is
    /// assigned over the returned order, so it is a stable row number for the
    /// default sort, not a wallet-internal id.
    async fn collect_notes(&self, w: &LoadedWallet) -> Vec<WalletNote> {
        // Clone the wallet handle out from under the client Mutex before any
        // wallet await: the sync loop's poll arm takes the same Mutex every
        // second, so holding it while queued behind the wallet lock would stall
        // the round too.
        let wallet = {
            let guard = w.client.lock().await;
            match guard.as_ref() {
                Some(client) => Arc::clone(client.wallet()),
                None => return Vec::new(),
            }
        };

        let Ok(wallet) = tokio::time::timeout(NOTES_READ_TIMEOUT, wallet.read()).await else {
            tracing::debug!("wallet lock busy past the notes deadline, serving the cached list");
            return w.notes.read().await.clone();
        };

        // Authoritative txid -> confirmed block, so a note can report the time of the
        // block it landed in and a note spent by transaction X the block X landed in.
        // An in-flight spend's transaction isn't confirmed yet, so it's absent here
        // and the note's spent height and time stay null.
        let blocks: HashMap<String, ConfirmedBlock> = wallet
            .wallet_transactions
            .values()
            .filter_map(|tx| {
                tx.status().get_confirmed_height().map(|h| {
                    (
                        tx.txid().to_string(),
                        ConfirmedBlock {
                            height: u32::from(h),
                            time: u64::from(tx.datetime()),
                        },
                    )
                })
            })
            .collect();

        let mut notes = Vec::new();
        let mut push = |pool, value, confirmed, height, spend_status, txid: &TxId, change| {
            notes.push(map_wallet_note(
                notes.len() as u32,
                pool,
                value,
                confirmed,
                height,
                spend_status,
                txid,
                change,
                &blocks,
            ));
        };
        for n in wallet.note_summaries::<IronwoodNote>(true).iter() {
            push(
                Pool::Ironwood,
                n.value,
                n.status.is_confirmed(),
                u32::from(n.block_height),
                n.spend_status,
                &n.txid,
                matches!(n.scope, Scope::Internal),
            );
        }
        for n in wallet.note_summaries::<OrchardNote>(true).iter() {
            push(
                Pool::Orchard,
                n.value,
                n.status.is_confirmed(),
                u32::from(n.block_height),
                n.spend_status,
                &n.txid,
                matches!(n.scope, Scope::Internal),
            );
        }
        for n in wallet.note_summaries::<SaplingNote>(true).iter() {
            push(
                Pool::Sapling,
                n.value,
                n.status.is_confirmed(),
                u32::from(n.block_height),
                n.spend_status,
                &n.txid,
                matches!(n.scope, Scope::Internal),
            );
        }
        for c in wallet.coin_summaries(true) {
            push(
                Pool::Transparent,
                c.value,
                c.status.is_confirmed(),
                u32::from(c.block_height),
                c.spend_status,
                &c.txid,
                matches!(c.scope, TransparentScope::Internal),
            );
        }
        drop(wallet);

        *w.notes.write().await = notes.clone();
        notes
    }

    /// Rebuild a Wallet's read caches (transactions, balance, addresses, notes) from
    /// its wallet in one client-lock acquisition. Best-effort: a transient read
    /// failure leaves the previous snapshot in place. Called at low-contention
    /// points (load, import, unlock, end of a sync round), never on a client
    /// request path.
    async fn refresh_snapshot(&self, w: &LoadedWallet) {
        let guard = w.client.lock().await;
        let Some(client) = guard.as_ref() else { return };

        if let Ok(summaries) = client.transaction_summaries(true).await {
            let spends = spends_by_tx(&summaries);
            let wallet = client.wallet().read().await;
            let mut counts: HashMap<TxId, Vec<PoolCount>> = wallet
                .wallet_transactions
                .values()
                .map(|tx| (tx.txid(), pool_counts(tx)))
                .collect();
            let ironwood = wallet.note_summaries::<IronwoodNote>(true);
            let orchard = wallet.note_summaries::<OrchardNote>(true);
            let sapling = wallet.note_summaries::<SaplingNote>(true);
            let change: HashSet<(TxId, Pool, u32)> = [
                (Pool::Ironwood, &ironwood),
                (Pool::Orchard, &orchard),
                (Pool::Sapling, &sapling),
            ]
            .into_iter()
            .flat_map(|(pool, notes)| {
                notes
                    .iter()
                    .filter(|n| matches!(n.scope, Scope::Internal))
                    .map(move |n| (n.txid, pool, n.output_index))
            })
            .chain(
                wallet
                    .coin_summaries(true)
                    .iter()
                    .filter(|c| matches!(c.scope, TransparentScope::Internal))
                    .map(|c| (c.txid, Pool::Transparent, c.output_index)),
            )
            .collect();
            drop(wallet);
            *w.txs.write().await = summaries
                .iter()
                .map(|s| {
                    let tx = map_tx(s, &spends, &client.chain_type());
                    Tx {
                        counts: counts.remove(&s.txid).unwrap_or_default(),
                        notes: own_once(tx.notes, |pool, index| {
                            change.contains(&(s.txid, pool, index))
                        }),
                        ..tx
                    }
                })
                .collect();
        }
        let mut confirmed_total = None;
        if let Ok(bal) = client.account_balance(AccountId::ZERO).await {
            confirmed_total = Some(total_confirmed_zats(&bal));
            *w.balance.write().await = Some(map_balance(&bal));
        }

        let chain = client.chain_type();
        let sapling_closes_at = chain.activation_height(NetworkUpgrade::Nu8).map(u32::from);
        let named = w.meta.read().await.addresses.clone();
        let addrs = {
            let wallet = client.wallet().read().await;
            let times: HashMap<TxId, u64> = wallet
                .wallet_transactions
                .values()
                .filter(|tx| tx.status().get_confirmed_height().is_some())
                .map(|tx| (tx.txid(), u64::from(tx.datetime())))
                .collect();
            let time = |txid: TxId| times.get(&txid).copied();
            let orchard: Vec<_> = wallet
                .wallet_outputs::<OrchardNote>()
                .into_iter()
                .map(|n| Receipt {
                    recipient: n.note().recipient().to_raw_address_bytes(),
                    txid: n.output_id().txid().to_string(),
                    time: time(n.output_id().txid()),
                })
                .chain(
                    wallet
                        .wallet_outputs::<IronwoodNote>()
                        .into_iter()
                        .map(|n| Receipt {
                            recipient: n.note().recipient().to_raw_address_bytes(),
                            txid: n.output_id().txid().to_string(),
                            time: time(n.output_id().txid()),
                        }),
                )
                .collect();
            let sapling: Vec<_> = wallet
                .wallet_outputs::<SaplingNote>()
                .into_iter()
                .map(|n| Receipt {
                    recipient: n.note().recipient().to_bytes(),
                    txid: n.output_id().txid().to_string(),
                    time: time(n.output_id().txid()),
                })
                .collect();
            let coins: Vec<_> = wallet
                .wallet_outputs::<TransparentCoin>()
                .into_iter()
                .map(|c| Receipt {
                    recipient: c.address().to_string(),
                    txid: c.output_id().txid().to_string(),
                    time: time(c.output_id().txid()),
                })
                .collect();
            let shielded = wallet
                .unified_addresses()
                .into_iter()
                .filter_map(|(id, ua)| match id {
                    WalletUnifiedAddressId::Shielded(id) => Some((id, ua)),
                    WalletUnifiedAddressId::PqTransparent(_) => None,
                });
            let unified = shielded.map(|(id, ua)| {
                let receivers = ua.address();
                let tallies = [
                    receivers
                        .orchard()
                        .map(|r| tally(Pool::Orchard, &r.to_raw_address_bytes(), &orchard)),
                    receivers.sapling().map(|r| {
                        tally(Pool::Sapling, &r.to_bytes(), &sapling).closing_at(sapling_closes_at)
                    }),
                ];
                let id = address_id(AddressKind::Unified, id.address_index);
                let meta = named.get(&id);
                address_row(
                    AddressKind::Unified,
                    id,
                    ua.encode(&chain),
                    meta,
                    tallies.into_iter().flatten().collect(),
                )
            });
            let transparent = wallet
                .transparent_addresses()
                .iter()
                .filter(|(id, _)| id.scope() == TransparentScope::External)
                .map(|(id, address)| {
                    let id = address_id(AddressKind::Transparent, id.address_index().index());
                    let meta = named.get(&id);
                    address_row(
                        AddressKind::Transparent,
                        id,
                        address.clone(),
                        meta,
                        vec![tally(Pool::Transparent, address, &coins)],
                    )
                });
            unified.chain(transparent).collect()
        };
        *w.addresses.write().await = addrs;
        drop(guard);

        if let Some(total) = confirmed_total {
            let mut meta = w.meta.write().await;
            if meta.last_balance != Some(total) {
                meta.last_balance = Some(total);
                let _ = meta.save(&w.paths.meta_file);
            }
        }

        // Warm the notes cache in the same low-contention window, so a later
        // getNotes that times out behind a sync round serves this snapshot's list
        // rather than an older one. After the guard drops: collect_notes takes the
        // client lock itself.
        self.collect_notes(w).await;
    }

    pub async fn set_wallet_label(&self, id: &str, label: &str) -> Result<WalletState> {
        let w = self.wallet(id).await?;
        let trimmed = label.trim();
        let mut meta = w.meta.write().await;
        meta.label = if trimmed.is_empty() {
            None
        } else {
            Some(trimmed.chars().take(64).collect())
        };
        meta.save(&w.paths.meta_file)?;
        drop(meta);
        Ok(self.wallet_state().await)
    }

    /// The address `new_address` would return next, in each encoding, without making
    /// it.
    async fn preview_address(&self) -> Result<AddressPreview> {
        let w = self.selected_or_err().await?;
        let guard = w.client.lock().await;
        let client = guard
            .as_ref()
            .ok_or_else(|| anyhow!("this Wallet is not open"))?;
        let chain = client.chain_type();
        let wallet = client.wallet().read().await;
        let keys = wallet
            .unified_key_store
            .get(&AccountId::ZERO)
            .ok_or_else(|| anyhow!("this Wallet has no keys"))?;

        let unused = wallet
            .unified_addresses()
            .into_keys()
            .filter_map(|id| match id {
                WalletUnifiedAddressId::Shielded(id) => Some(id.address_index + 1),
                WalletUnifiedAddressId::PqTransparent(_) => None,
            })
            .max()
            .unwrap_or(0);
        let unified = keys
            .find_unified_address(unused, ReceiverSelection::orchard_only())
            .ok()
            .map(|(_, ua)| ua);

        let newest = wallet
            .transparent_addresses()
            .iter()
            .filter(|(id, _)| id.scope() == TransparentScope::External)
            .max_by_key(|(id, _)| id.address_index());
        let transparent = match newest {
            Some((id, address)) => {
                let paid = wallet
                    .wallet_outputs::<TransparentCoin>()
                    .iter()
                    .any(|coin| coin.address() == address);
                if paid {
                    id.address_index()
                        .next()
                        .and_then(|next| keys.generate_transparent_address(next, id.scope()).ok())
                        .map(|next| encode_address(&chain, next))
                } else {
                    Some(address.clone())
                }
            }
            None => None,
        };

        let encoded = |revision| {
            let ua = unified.as_ref()?;
            encode_unified_address(&chain, ua, revision_of(revision)).ok()
        };
        Ok(AddressPreview {
            r0: encoded(AddressRevision::R0),
            r2: encoded(AddressRevision::R2),
            tex: transparent.as_deref().and_then(tex_encoding),
            transparent,
        })
    }

    /// Make an address on the Selected Wallet and return its row. A transparent
    /// address is not made while the newest one is unpaid: the wallet library
    /// refuses the gap, so that one is named and returned in its place.
    async fn new_address(&self, args: NewAddressArgs) -> Result<WalletAddress> {
        let w = self.selected_or_err().await?;
        let id = {
            let mut guard = w.client.lock().await;
            let client = guard
                .as_mut()
                .ok_or_else(|| anyhow!("this Wallet is not open"))?;
            match args.kind {
                AddressKind::Unified => {
                    let (made, _) = client
                        .generate_unified_address(
                            ReceiverSelection::orchard_only(),
                            revision_of(args.revision),
                            AccountId::ZERO,
                        )
                        .await
                        .map_err(|e| anyhow!("couldn't make the address: {e}"))?;
                    address_id(AddressKind::Unified, made.address_index)
                }
                AddressKind::Transparent => {
                    let index = match client
                        .generate_transparent_address(AccountId::ZERO, true)
                        .await
                    {
                        Ok((made, _)) => made.address_index().index(),
                        Err(KeyError::GapError) => client
                            .transparent_addresses()
                            .await
                            .keys()
                            .filter(|id| id.scope() == TransparentScope::External)
                            .map(|id| id.address_index().index())
                            .max()
                            .ok_or_else(|| anyhow!("this Wallet has no transparent address"))?,
                        Err(e) => return Err(anyhow!("couldn't make the address: {e}")),
                    };
                    address_id(AddressKind::Transparent, index)
                }
            }
        };

        let label = clean_label(&args.label);
        let shown = AddressMeta {
            label,
            tex: args.kind == AddressKind::Transparent && args.tex,
        };
        if !shown.is_empty() {
            let mut meta = w.meta.write().await;
            meta.addresses.insert(id.clone(), shown);
            meta.save(&w.paths.meta_file)?;
        }
        self.refresh_snapshot(&w).await;
        let made = w
            .addresses
            .read()
            .await
            .iter()
            .find(|a| a.id == id)
            .cloned();
        made.ok_or_else(|| anyhow!("the new address is not in the Wallet"))
    }

    /// Name an address of the Selected Wallet, or clear its name with an empty
    /// label, and return every row.
    async fn set_address_label(&self, id: &str, label: &str) -> Result<Vec<WalletAddress>> {
        let w = self.selected_or_err().await?;
        let label = clean_label(label);
        {
            let mut meta = w.meta.write().await;
            let mut entry = meta.addresses.remove(id).unwrap_or_default();
            entry.label = label.clone();
            if !entry.is_empty() {
                meta.addresses.insert(id.to_owned(), entry);
            }
            meta.save(&w.paths.meta_file)?;
        }
        let mut addresses = w.addresses.write().await;
        if let Some(row) = addresses.iter_mut().find(|a| a.id == id) {
            row.label = label;
        }
        Ok(addresses.clone())
    }

    async fn import_ufvk(self: &Arc<Self>, args: ImportUfvkArgs) -> Result<WalletState> {
        // ADR-0002: the network is derived from the key, never trusted from the
        // client. Reject any disagreement between the key and the requested
        // network before touching disk.
        let identity = parse_ufvk(&args.ufvk).map_err(|e| anyhow!("{e}"))?;
        let key_network = match identity.network {
            UfvkNetwork::Mainnet => Network::Mainnet,
            UfvkNetwork::Testnet => Network::Testnet,
            UfvkNetwork::Regtest => Network::Regtest,
        };
        if key_network != args.network {
            return Err(anyhow!(
                "the key is {:?} but the import requested {:?}",
                identity.network,
                args.network
            ));
        }

        let held = self.session_passphrase.lock().await.clone();
        let passphrase = match held {
            Some(p) => p,
            None => Zeroizing::new(
                args.passphrase
                    .ok_or_else(|| anyhow!("no passphrase provided for the first import"))?,
            ),
        };

        let chain = chain_of(args.network);
        let birthday = resolve_birthday(&args.birthday, &chain);
        tracing::debug!(resolved_birthday = birthday, "resolved wallet birthday");
        // Pin the Initial-scan boundary at the current chain tip (ADR-0006). This
        // GetLightdInfo also fails fast on an unreachable or wrong Indexer, before the
        // wallet file is written.
        let indexer_uri: http::Uri = args
            .indexer_uri
            .parse()
            .map_err(|_| anyhow!("invalid indexer uri"))?;
        let scan_target_height = indexer_tip(&indexer_uri).await?;
        // Record the Anchor (docs/adr/0010): the hash of the block at the birthday
        // (or the tip, for a birthday in the future), clamped to ≥1 since block 0
        // isn't served. Every later sync round verifies it, so a swapped chain is
        // refused instead of ground through. Still before any disk write.
        let anchor_height = birthday.min(scan_target_height).max(1);
        let anchor_hash = fetch_block_hash(&indexer_uri, anchor_height)
            .await?
            .ok_or_else(|| anyhow!("that server has no block at height {anchor_height}"))?;
        let meta = Meta {
            network: args.network,
            indexer_uri: args.indexer_uri.clone(),
            import_type: ImportType::Ufvk,
            view_mode: ViewMode::Full,
            birthday_height: birthday,
            scan_target_height,
            encrypted: true,
            fingerprint: Some(identity.fingerprint.clone()),
            label: None,
            notifications_enabled: true,
            // A fresh Wallet starts private: fiat stays off until the user consents
            // anew (docs/adr/0008). Discreet mode is app-wide (docs/adr/0009).
            fiat_enabled: false,
            discreet: false,
            anchor_height,
            anchor_hash: Some(anchor_hash),
            last_balance: None,
            addresses: BTreeMap::new(),
        };

        // Each UFVK lands under wallets/<fingerprint>/. A re-import of the same key
        // retires the running Wallet and overwrites its dir.
        let id = identity.fingerprint.clone();
        if let Some(previous) = self.wallets.write().await.remove(&id) {
            previous.retire().await;
        }
        let wallet_paths = self.paths.for_wallet(&id);
        let _ = std::fs::remove_dir_all(&wallet_paths.wallet_dir);
        let _ = std::fs::remove_file(&wallet_paths.notified_file);
        wallet_paths.ensure_dirs()?;

        // `create` writes the wallet file before it returns, so a caller can rely
        // on the wallet existing the moment import returns.
        let client = LightClient::create(
            FileStore::new(wallet_paths.wallet_file()),
            chain,
            indexer_uri,
            WalletConfig::Ufvk {
                ufvk: args.ufvk,
                birthday: Birthday::Height(birthday),
                wallet_settings: wallet_settings(),
            },
            Encryption::Passphrase(EncryptionConfig::new(String::clone(&passphrase))),
        )
        .await
        .map_err(|e| anyhow!("client creation failed: {e:?}"))?;

        meta.save(&wallet_paths.meta_file)?;
        let wallet = Arc::new(LoadedWallet::new(id.clone(), wallet_paths, meta));
        *wallet.client.lock().await = Some(client);
        self.wallets
            .write()
            .await
            .insert(id.clone(), Arc::clone(&wallet));
        self.paths.write_selected_id(&id)?;

        *self.session_passphrase.lock().await = Some(passphrase.clone());
        self.encrypted.store(true, Ordering::SeqCst);
        self.session_locked.store(false, Ordering::SeqCst);
        // Prime the cache (empty history, fixed addresses, zero balance) so the
        // GUI's post-import queries don't block on the starting scan.
        self.refresh_snapshot(&wallet).await;
        self.spawn_sync_loop(&wallet);
        // A first import into a store that still holds closed encrypted Wallets
        // (an import taken while locked) opens them with the same Passphrase.
        let (opened, failed) = self.open_closed(&passphrase).await;
        self.start_opened(opened, failed).await;

        Ok(self.wallet_state().await)
    }

    /// Try the Passphrase on every encrypted Wallet still closed and not
    /// Unavailable. Returns the ones it opened and the ones it did not.
    async fn open_closed(
        &self,
        passphrase: &str,
    ) -> (
        Vec<Arc<LoadedWallet>>,
        Vec<(Arc<LoadedWallet>, anyhow::Error)>,
    ) {
        let mut opened = Vec::new();
        let mut failed = Vec::new();
        for wallet in self.all_wallets().await {
            if !wallet.meta.read().await.encrypted
                || wallet.is_open().await
                || wallet.unavailable.read().await.is_some()
            {
                continue;
            }
            match wallet.open(Unlock::Passphrase(passphrase.to_owned())).await {
                Ok(()) => opened.push(wallet),
                Err(e) => failed.push((wallet, e)),
            }
        }
        (opened, failed)
    }

    /// Bring freshly opened Wallets into Tip-follow, and mark the ones the held
    /// Passphrase did not open as Unavailable rather than blocking the rest.
    async fn start_opened(
        self: &Arc<Self>,
        opened: Vec<Arc<LoadedWallet>>,
        failed: Vec<(Arc<LoadedWallet>, anyhow::Error)>,
    ) {
        for (wallet, e) in failed {
            tracing::warn!(id = %wallet.id, "the held passphrase does not open this wallet: {e}");
            *wallet.unavailable.write().await = Some(format!("unlock failed: {e}"));
        }
        for wallet in &opened {
            self.refresh_snapshot(wallet).await;
            self.spawn_sync_loop(wallet);
        }
    }

    /// Clear the GUI session lock once the passphrase checks out, then make sure
    /// every Wallet is open and syncing. Two paths: a warm re-entry when the
    /// Passphrase is already held (a Sign Out or a GUI quit left the clients in
    /// memory), verified offline against it; and a cold open after a restart, which
    /// decrypts every encrypted file with the one Passphrase (docs/adr/0011). A
    /// wrong passphrase is rejected in both. A file the Passphrase opens every
    /// other Wallet with but not this one is an invariant violation: that Wallet
    /// becomes Unavailable rather than blocking the rest.
    async fn unlock(self: &Arc<Self>, passphrase: Zeroizing<String>) -> Result<WalletState> {
        if self.session_passphrase.lock().await.is_some() {
            if self.verify_passphrase(&passphrase).await {
                self.session_locked.store(false, Ordering::SeqCst);
                return Ok(self.wallet_state().await);
            }
            return Err(anyhow!("incorrect passphrase"));
        }
        if !self.encrypted.load(Ordering::SeqCst) {
            // A plaintext-only store has no passphrase to check.
            self.session_locked.store(false, Ordering::SeqCst);
            return Ok(self.wallet_state().await);
        }

        let (opened, failed) = self.open_closed(&passphrase).await;
        if opened.is_empty() && !failed.is_empty() {
            return Err(anyhow!("incorrect passphrase"));
        }

        *self.session_passphrase.lock().await = Some(passphrase);
        self.session_locked.store(false, Ordering::SeqCst);
        // Nudge the price loop: if fiat was enabled, it was parked while locked.
        self.price_restart.notify_one();
        self.start_opened(opened, failed).await;
        Ok(self.wallet_state().await)
    }

    /// Point the Selected Wallet at a different Indexer (AUZ-47). The candidate is
    /// validated with real `GetLightdInfo`/`GetBlock` calls first (see
    /// [`observe_chain`]): a reachable-but-not-an-indexer endpoint, and one serving a
    /// chain without this Wallet's Anchor (docs/adr/0010), are both rejected before
    /// anything changes. Only then is the gRPC client swapped in place, so the wallet
    /// file is never reopened and in-flight scanned data and the autosave task
    /// survive. The saved value is left untouched on any failure.
    ///
    /// The switch is handed to the Wallet's running sync loop rather than spawning
    /// a second one: `stop_sync` ends the current round (bound to the old Indexer)
    /// and a restart signal wakes the loop to begin a fresh round against the new
    /// Indexer at once. Keeping a single loop means the sync task is reaped
    /// normally, avoiding the stuck `SyncAlreadyRunning` a second loop would hit.
    async fn set_indexer(&self, indexer_uri: String) -> Result<WalletState> {
        let w = self.selected_or_err().await?;
        if self.session_locked.load(Ordering::SeqCst) {
            return Err(anyhow!(
                "wallet is locked; unlock before changing the indexer"
            ));
        }
        let uri: http::Uri = indexer_uri
            .parse()
            .map_err(|_| anyhow!("invalid indexer uri"))?;

        // Probe outside the client lock: a fresh connection plus one GetLightdInfo
        // and one GetBlock, so a slow or dead candidate doesn't block reads on the
        // live client. A candidate on a different chain is rejected inline; the
        // current Indexer keeps running.
        let (anchor_height, anchor_hash, scan_target_height) = {
            let meta = w.meta.read().await;
            (
                meta.anchor_height,
                meta.anchor_hash.clone(),
                meta.scan_target_height,
            )
        };
        let obs = observe_chain(&uri, anchor_hash.as_ref().map(|_| anchor_height)).await?;
        if let ChainVerdict::WrongChain { detail } = chain_verdict(
            anchor_height,
            anchor_hash.as_deref(),
            scan_target_height,
            &obs,
        ) {
            return Err(anyhow!(
                "that server is serving a different chain than this Wallet synced: {detail}."
            ));
        }

        {
            let mut guard = w.client.lock().await;
            let client = guard
                .as_mut()
                .ok_or_else(|| anyhow!("no wallet to set the indexer for"))?;
            client
                .set_indexer_uri(uri)
                .await
                .map_err(|e| anyhow!("could not connect to indexer: {e}"))?;
            // End the in-flight round (it's bound to the old Indexer) so the loop's
            // next round picks up the new one. The same loop reaps the task normally.
            let _ = client.stop_sync();
        }

        // Persist only once the new Indexer connected, so a rejected URI never sticks.
        {
            let mut meta = w.meta.write().await;
            meta.indexer_uri = indexer_uri.clone();
            meta.save(&w.paths.meta_file)?;
        }

        w.set_sync(|s| s.state = SyncState::STARTING).await;
        // A switch starts a fresh episode, so a dead or wrong new Indexer notifies too.
        if let Some(host) = indexer_host(&indexer_uri) {
            self.unreachable_notified
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&host);
        }
        w.wrong_chain_notified.store(false, Ordering::SeqCst);
        // Cut short any idle/backoff wait so the new round starts now.
        w.restart.notify_one();

        Ok(self.wallet_state().await)
    }

    /// Drop a Wallet's scanned history and scan again from its Birthday. The flag
    /// is picked up by the next round; stopping the in-flight one and waking the
    /// loop makes that round start now. The engine does the clearing itself, so
    /// nothing here touches the wallet file. The returned state is the Selected
    /// Wallet's, whichever Wallet was rescanned.
    async fn rescan(&self, id: &str) -> Result<WalletState> {
        let w = self.wallet(id).await?;
        if let Some(reason) = w.unavailable.read().await.as_deref() {
            return Err(anyhow!("this Wallet can't be rescanned: {reason}"));
        }
        w.rescan_pending.store(true, Ordering::SeqCst);
        {
            let guard = w.client.lock().await;
            let client = guard
                .as_ref()
                .ok_or_else(|| anyhow!("no wallet to rescan"))?;
            let _ = client.stop_sync();
        }
        w.set_sync(|s| {
            s.state = SyncState::STARTING;
            s.percent = 0;
        })
        .await;
        w.restart.notify_one();
        Ok(self.wallet_state().await)
    }

    /// Start a fresh sync round for a Wallet now: the manual nudge behind the
    /// dashboard's sync error pill. The loop already retries failed rounds on its
    /// own with a growing backoff (CONTEXT.md "Tip-follow": sync is never started
    /// by hand), so all this does is end the stalled round and cut the wait short,
    /// for the moment the user has fixed the cause (a router reboot, a restarted
    /// Indexer) and doesn't want to sit out the backoff. Nothing is cleared or
    /// reset beyond that: the same Indexer is probed again, and if it is still
    /// down the round fails and the backoff resumes. The returned state is the
    /// Selected Wallet's, whichever Wallet was nudged.
    async fn restart_sync(&self, id: Option<&str>) -> Result<WalletState> {
        let w = match id {
            Some(id) => self.wallet(id).await?,
            None => self.selected_or_err().await?,
        };
        if let Some(reason) = w.unavailable.read().await.as_deref() {
            return Err(anyhow!("this Wallet can't be restarted: {reason}"));
        }
        {
            let guard = w.client.lock().await;
            let client = guard
                .as_ref()
                .ok_or_else(|| anyhow!("no wallet to restart sync for"))?;
            let _ = client.stop_sync();
        }
        w.set_sync(|s| s.state = SyncState::STARTING).await;
        w.restart.notify_one();
        Ok(self.wallet_state().await)
    }

    /// Toggle whether a Wallet's transaction and scan-complete toasts fire, the
    /// Selected one when `id` is `None`. The in-memory atomic gates the hot notify
    /// path; the meta flag persists the choice. The "Indexer unreachable" alert is
    /// independent and keeps firing either way. The returned state is always the
    /// Selected Wallet's, whichever Wallet was toggled.
    async fn set_notifications(&self, enabled: bool, id: Option<&str>) -> Result<WalletState> {
        let w = match id {
            Some(id) => self.wallet(id).await?,
            None => self.selected_or_err().await?,
        };
        let mut meta = w.meta.write().await;
        meta.notifications_enabled = enabled;
        meta.save(&w.paths.meta_file)?;
        drop(meta);
        w.notifications_enabled.store(enabled, Ordering::SeqCst);
        Ok(self.wallet_state().await)
    }

    /// Turn fiat price display on or off for the Selected Wallet. Enabling records
    /// the user's consent to the price egress (docs/adr/0008) and wakes the price
    /// loop so the first value lands promptly; disabling on the last consenting
    /// Wallet parks the loop, stopping all price requests.
    async fn set_fiat_enabled(&self, enabled: bool) -> Result<WalletState> {
        let w = self.selected_or_err().await?;
        let mut meta = w.meta.write().await;
        meta.fiat_enabled = enabled;
        meta.save(&w.paths.meta_file)?;
        drop(meta);
        w.fiat_enabled.store(enabled, Ordering::SeqCst);
        if enabled {
            self.price_restart.notify_one();
        }
        Ok(self.wallet_state().await)
    }

    /// Turn Discreet mode on or off (docs/adr/0009). The GUI does its own masking off
    /// the returned state; the daemon's side of the deal is redacting notification text.
    async fn set_discreet(&self, enabled: bool) -> Result<WalletState> {
        Settings { discreet: enabled }.save(&self.paths.settings_file)?;
        self.discreet.store(enabled, Ordering::SeqCst);
        Ok(self.wallet_state().await)
    }

    /// The current reconciled spot, or `None` if nothing has been fetched yet. Stamps
    /// `stale` when the last fetch is older than [`SPOT_STALE_AFTER`] so the GUI can grey it.
    async fn spot_price(&self) -> Option<PriceSpot> {
        let mut spot = self.price_cache.read().await.spot.clone()?;
        let age = now_secs().saturating_sub(spot.fetched_at);
        spot.stale = age > SPOT_STALE_AFTER.as_secs();
        Some(spot)
    }

    /// The full reconciled daily series, oldest first. The GUI clips it to the selected
    /// Span and multiplies each day by the balance held then.
    async fn price_history(&self) -> Vec<PricePoint> {
        self.price_cache
            .read()
            .await
            .daily
            .values()
            .cloned()
            .collect()
    }

    /// Remove one Wallet: retire its loop, drop it from the registry and wipe its
    /// directory. The other Wallets keep syncing. When the removed one was
    /// Selected, `select` (the GUI's most recently used other Wallet) takes over,
    /// falling back to the first remaining one. The session Passphrase is kept so
    /// a later Add wallet skips Set Password (docs/adr/0004).
    async fn remove(&self, id: &str, select: Option<&str>) -> Result<WalletState> {
        let wallet = self
            .wallets
            .write()
            .await
            .remove(id)
            .ok_or_else(|| anyhow!("no wallet with id {id}"))?;
        wallet.retire().await;
        let _ = std::fs::remove_dir_all(self.paths.wallets_dir.join(id));

        if self.paths.read_selected_id()?.as_deref() == Some(id) {
            let remaining = self.all_wallets().await;
            let next = select
                .filter(|s| remaining.iter().any(|w| w.id == *s))
                .map(str::to_owned)
                .or_else(|| remaining.first().map(|w| w.id.clone()));
            match next {
                Some(next) => self.paths.write_selected_id(&next)?,
                None => self.paths.clear_selected_id()?,
            }
        }
        Ok(self.wallet_state().await)
    }

    /// Wipe every Wallet and forget the Passphrase: the way out of a forgotten
    /// Passphrase, since encrypted Wallets cannot be recovered (docs/adr/0004).
    async fn start_over(&self) -> Result<()> {
        let wallets: Vec<_> = self.wallets.write().await.drain().map(|(_, w)| w).collect();
        for wallet in wallets {
            wallet.retire().await;
            let _ = std::fs::remove_dir_all(self.paths.wallets_dir.join(&wallet.id));
        }
        *self.session_passphrase.lock().await = None;
        self.session_locked.store(false, Ordering::SeqCst);
        self.encrypted.store(false, Ordering::SeqCst);
        self.unreachable_notified
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .clear();
        self.paths.clear_selected_id()?;
        self.paths.ensure_dirs()?;
        Ok(())
    }

    /// Re-authenticate a passphrase against the held session passphrase, the one
    /// that opened every Wallet. Used by the Remove dialog before it wipes
    /// anything (docs/adr/0004), by `exportUfvk`, and by a warm `unlock`. False
    /// when nothing is held. A failure costs a delay that grows with each
    /// consecutive miss, taken while the gate is held so attempts serialize.
    async fn verify_passphrase(&self, passphrase: &str) -> bool {
        let mut failures = self.verify_failures.lock().await;
        let matched = match &*self.session_passphrase.lock().await {
            Some(held) => ct_eq(held.as_bytes(), passphrase.as_bytes()),
            None => false,
        };
        if matched {
            *failures = 0;
            return true;
        }
        *failures = failures.saturating_add(1);
        tokio::time::sleep(verify_delay(*failures)).await;
        false
    }

    /// The UFVK a Wallet was imported from, re-encoded off its open engine so it comes
    /// back in the same form the user pasted (mainnet `uview1...`, or the regtest HRP).
    /// Gated on the held session Passphrase, the check Remove makes, so a left-open
    /// window cannot release key material. An Unavailable Wallet, or one still waiting
    /// for the Passphrase, has no engine to read and says so.
    async fn export_ufvk(&self, id: &str, passphrase: &str) -> Result<String> {
        if !self.verify_passphrase(passphrase).await {
            return Err(anyhow!("passphrase does not match"));
        }
        let w = self.wallet(id).await?;
        // Clone the wallet handle out from under the client Mutex before awaiting the
        // wallet lock: the sync loop takes the same Mutex every second (see
        // `collect_notes`). The wait itself is unbounded, since export is a one-shot
        // the user asked for and a stale answer is not an option.
        let (wallet, chain) = {
            let guard = w.client.lock().await;
            let client = guard
                .as_ref()
                .ok_or_else(|| anyhow!("wallet {id} is not open"))?;
            (Arc::clone(client.wallet()), client.chain_type())
        };
        let store = wallet.read().await;
        let key_store = store
            .unified_key_store
            .get(&AccountId::ZERO)
            .ok_or_else(|| anyhow!("wallet {id} has no account 0"))?;
        let ufvk = UnifiedFullViewingKey::try_from(key_store)
            .map_err(|e| anyhow!("wallet {id} holds no viewing key: {e}"))?;
        ufvk.encode(&chain)
            .map_err(|e| anyhow!("wallet {id} holds a viewing key with no encoding: {e}"))
    }

    /// Arm the GUI session lock without disturbing the open Wallets. Sign Out calls
    /// this: the clients and sync loops keep running so notifications survive, but
    /// the next GUI session must re-authenticate before any wallet read.
    fn lock_session(&self) {
        self.session_locked.store(true, Ordering::SeqCst);
    }

    /// Whether the GUI session is locked. Read by the IPC layer to gate pushed events.
    pub fn session_locked(&self) -> bool {
        self.session_locked.load(Ordering::SeqCst)
    }

    /// A GUI event subscriber connected.
    pub fn subscriber_joined(&self) {
        self.subscribers.fetch_add(1, Ordering::SeqCst);
    }

    /// A GUI event subscriber disconnected. When the last one leaves, an encrypted
    /// store re-arms the session lock so the next GUI session re-authenticates. The
    /// Wallets stay open and syncing. Plaintext wallets hold no passphrase, so they
    /// don't relock.
    pub fn subscriber_left(&self) {
        if self.subscribers.fetch_sub(1, Ordering::SeqCst) == 1
            && self.encrypted.load(Ordering::SeqCst)
        {
            self.session_locked.store(true, Ordering::SeqCst);
        }
    }

    fn spawn_sync_loop(self: &Arc<Self>, wallet: &Arc<LoadedWallet>) {
        let service = Arc::clone(self);
        let wallet = Arc::clone(wallet);
        let generation = wallet.generation.load(Ordering::SeqCst);
        tokio::spawn(async move { service.run_sync_loop(wallet, generation).await });
    }

    /// One long-lived task per daemon. It parks while no Wallet has fiat on or none is
    /// open, so nothing is fetched without the user's consent, and wakes to refresh the
    /// spot on [`SPOT_INTERVAL`] once enabled. The daily series is fetched at most once
    /// per UTC day.
    fn spawn_price_loop(self: &Arc<Self>) {
        let service = Arc::clone(self);
        tokio::spawn(async move { service.run_price_loop().await });
    }

    /// Whether any open Wallet has consented to the price egress.
    async fn any_fiat_enabled(&self) -> bool {
        for wallet in self.all_wallets().await {
            if wallet.fiat_enabled.load(Ordering::SeqCst) && wallet.is_open().await {
                return true;
            }
        }
        false
    }

    async fn run_price_loop(self: Arc<Self>) {
        let fetcher = match PriceFetcher::new() {
            Ok(f) => f,
            Err(e) => {
                tracing::warn!("price fetcher unavailable, fiat display disabled: {e}");
                return;
            }
        };
        let mut last_daily: Option<String> = None;
        loop {
            // No price egress while the session is locked: there's no fiat UI to feed, and
            // the wallets should stay quiet to the price providers until the GUI is unlocked.
            let active =
                !self.session_locked.load(Ordering::SeqCst) && self.any_fiat_enabled().await;
            if !active {
                tokio::select! {
                    _ = self.price_restart.notified() => {}
                    _ = tokio::time::sleep(SPOT_INTERVAL) => {}
                }
                continue;
            }

            self.refresh_spot(&fetcher).await;
            let today = today();
            if last_daily.as_deref() != Some(today.as_str()) && self.refresh_daily(&fetcher).await {
                last_daily = Some(today);
            }

            tokio::select! {
                _ = tokio::time::sleep(SPOT_INTERVAL) => {}
                _ = self.price_restart.notified() => {}
            }
        }
    }

    async fn refresh_spot(&self, fetcher: &PriceFetcher) {
        match fetcher.spot().await {
            Ok(spot) => {
                {
                    let mut cache = self.price_cache.write().await;
                    cache.spot = Some(spot.clone());
                    if let Err(e) = cache.save(&self.paths.price_cache_file) {
                        tracing::warn!("persisting price cache failed: {e}");
                    }
                }
                let _ = self.events.send(SyncEvent::PriceUpdate { spot });
            }
            Err(e) => tracing::warn!("spot refresh failed, keeping last known: {e}"),
        }
    }

    /// Merge freshly fetched daily marks into the cache, keeping existing days immutable.
    /// Returns whether anything came back, so a failed fetch retries next tick rather than
    /// marking the day done.
    async fn refresh_daily(&self, fetcher: &PriceFetcher) -> bool {
        // Once the deep history is cached, fetch only from the newest cached day forward, so
        // the daily refresh stops re-paging Coinbase back to 2020 every day (docs/adr/0008).
        let since = self.price_cache.read().await.daily_since();
        let fresh = fetcher.daily(since.as_deref()).await;
        if fresh.is_empty() {
            return false;
        }
        let mut cache = self.price_cache.write().await;
        for (date, point) in fresh {
            cache.daily.entry(date).or_insert(point);
        }
        if let Err(e) = cache.save(&self.paths.price_cache_file) {
            tracing::warn!("persisting price cache failed: {e}");
        }
        true
    }

    async fn run_sync_loop(self: Arc<Self>, w: Arc<LoadedWallet>, generation: u64) {
        let mut backoff = BACKOFF_MIN;
        loop {
            if w.generation.load(Ordering::SeqCst) != generation {
                tracing::debug!(id = %w.id, "sync loop {generation} retiring");
                return;
            }
            match self.sync_round(&w, generation).await {
                Ok(()) => {
                    backoff = BACKOFF_MIN;
                    // A round got through, so the episode (if any) is over: a later one notifies again.
                    self.clear_unreachable_episode(&w).await;
                    w.wrong_chain_notified.store(false, Ordering::SeqCst);
                    self.adopt_anchor_if_missing(&w).await;
                    // A restart signal (e.g. an Indexer change) cuts the idle wait short.
                    tokio::select! {
                        _ = tokio::time::sleep(IDLE_INTERVAL) => {}
                        _ = w.restart.notified() => {}
                    }
                }
                Err(e) => {
                    tracing::warn!(
                        id = %w.id,
                        "sync round failed: {}; unreachable={}; wrong_chain={}; backing off {backoff:?}",
                        e.message,
                        e.unreachable,
                        e.wrong_chain,
                    );
                    self.note_round_failure(&w, e).await;
                    // A restart signal cuts the backoff short and resets it, so switching
                    // to a working Indexer recovers at once instead of after the backoff.
                    tokio::select! {
                        _ = tokio::time::sleep(backoff) => {
                            backoff = (backoff * 2).min(BACKOFF_MAX);
                        }
                        _ = w.restart.notified() => {
                            backoff = BACKOFF_MIN;
                        }
                    }
                }
            }
        }
    }

    /// A round got through on this Wallet's Indexer, so that host's outage is over.
    async fn clear_unreachable_episode(&self, w: &LoadedWallet) {
        let host = indexer_host(&w.meta.read().await.indexer_uri);
        if let Some(host) = host {
            self.unreachable_notified
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .remove(&host);
        }
    }

    /// Publish a failed round to the Wallet's status snapshot, the event stream, and
    /// (for the actionable causes) a desktop notification. An unreachable Indexer
    /// notifies once per host per episode, however many Wallets use it; a wrong
    /// chain notifies once per Wallet, since the Anchor is a per-Wallet fact.
    /// Recovery, an Indexer change, or a fresh loop re-arms both. Both alerts
    /// bypass `notifications_enabled`: that gate covers movement toasts, and a
    /// wallet that has silently stopped syncing is worse than an unwanted
    /// notification.
    async fn note_round_failure(&self, w: &LoadedWallet, err: RoundError) {
        let RoundError {
            message,
            unreachable,
            wrong_chain,
        } = err;
        let fault = if unreachable {
            Some(SyncFault::Unreachable)
        } else if wrong_chain {
            Some(SyncFault::WrongChain)
        } else {
            None
        };
        w.set_sync(|s| {
            s.state = SyncState::Error {
                message: message.clone(),
                fault,
            }
        })
        .await;
        let _ = self.events.send(SyncEvent::Error {
            wallet_id: w.id.clone(),
            message,
            unreachable,
            wrong_chain,
        });
        if unreachable {
            let host = indexer_host(&w.meta.read().await.indexer_uri);
            let first_this_episode = {
                let mut notified = self
                    .unreachable_notified
                    .lock()
                    .unwrap_or_else(|e| e.into_inner());
                notified.insert(host.clone().unwrap_or_default())
            };
            if first_this_episode {
                let body = format!(
                    "Pendrake can't reach {}. Open to choose another server.",
                    host.as_deref().unwrap_or("your Indexer"),
                );
                let _ = self.notifier.notify(
                    "Can't reach your Indexer",
                    &body,
                    "pendrake://settings/indexer",
                );
            }
        }
        if wrong_chain && !w.wrong_chain_notified.swap(true, Ordering::SeqCst) {
            let label = w.label().await;
            let _ = self.notifier.notify(
                &format!("{label}: Wrong chain detected"),
                "Your Indexer is serving a different chain than this Wallet synced. Open to review.",
                &format!("pendrake://settings/indexer?wallet={}", w.id),
            );
        }
    }

    /// The pre-round identity check (docs/adr/0010): ask the Indexer for its tip and
    /// the block at the Wallet's anchor height, and refuse the round on a mismatch.
    /// A server that doesn't answer is an outage, never a chain verdict.
    async fn verify_chain_identity(&self, w: &LoadedWallet) -> Result<(), RoundError> {
        let (indexer_uri, anchor_height, anchor_hash, scan_target_height) = {
            let meta = w.meta.read().await;
            (
                meta.indexer_uri.clone(),
                meta.anchor_height,
                meta.anchor_hash.clone(),
                meta.scan_target_height,
            )
        };
        let uri: http::Uri = indexer_uri
            .parse()
            .map_err(|_| anyhow!("invalid indexer uri"))?;
        let obs = observe_chain(&uri, anchor_hash.as_ref().map(|_| anchor_height))
            .await
            .map_err(|e| RoundError {
                message: e.to_string(),
                unreachable: true,
                wrong_chain: false,
            })?;
        match chain_verdict(
            anchor_height,
            anchor_hash.as_deref(),
            scan_target_height,
            &obs,
        ) {
            ChainVerdict::WrongChain { detail } => Err(RoundError {
                message: format!(
                    "your Indexer is serving a different chain than this Wallet synced: {detail}"
                ),
                unreachable: false,
                wrong_chain: true,
            }),
            ChainVerdict::Match | ChainVerdict::Unanchored => Ok(()),
        }
    }

    /// TOFU for a wallet imported before Anchors existed (docs/adr/0010): after a
    /// good round, record the chain it just synced against as the one to hold to.
    /// Every failure just retries on a later round; adoption never fails the loop.
    async fn adopt_anchor_if_missing(&self, w: &LoadedWallet) {
        let (uri, birthday) = {
            let meta = w.meta.read().await;
            if meta.anchor_hash.is_some() {
                return;
            }
            (meta.indexer_uri.clone(), meta.birthday_height)
        };
        let Ok(uri) = uri.parse::<http::Uri>() else {
            return;
        };
        let tip = match indexer_tip(&uri).await {
            Ok(tip) => tip,
            Err(e) => {
                tracing::debug!("anchor adoption skipped: {e}");
                return;
            }
        };
        let height = birthday.min(tip).max(1);
        let hash = match fetch_block_hash(&uri, height).await {
            Ok(Some(hash)) => hash,
            Ok(None) => {
                tracing::debug!("anchor adoption skipped: no block at {height}");
                return;
            }
            Err(e) => {
                tracing::debug!("anchor adoption skipped: {e}");
                return;
            }
        };
        // Re-check under the write lock: an import may have raced in its own anchor.
        let mut meta = w.meta.write().await;
        if meta.anchor_hash.is_none() {
            meta.anchor_height = height;
            meta.anchor_hash = Some(hash);
            if let Err(e) = meta.save(&w.paths.meta_file) {
                tracing::warn!("could not persist the adopted anchor: {e}");
            }
            tracing::info!(id = %w.id, "adopted chain anchor at height {height}");
        }
    }

    async fn sync_round(&self, w: &LoadedWallet, generation: u64) -> Result<(), RoundError> {
        w.set_sync(|s| s.state = SyncState::STARTING).await;

        // Refuse the round before the wallet is touched if the Indexer is on a
        // different chain (docs/adr/0010). Aborting here never takes the client
        // lock, so the wallet file stays frozen and unlock stays responsive.
        self.verify_chain_identity(w).await?;

        let rescan = w.rescan_pending.swap(false, Ordering::SeqCst);
        // Subscribe before kicking the sync task off so the SessionStarted event,
        // which carries the progress denominator, is never missed.
        let mut events = {
            let mut guard = w.client.lock().await;
            let client = guard.as_mut().ok_or_else(|| anyhow!("no wallet"))?;
            let rx = client.subscribe_sync_events();
            let started = if rescan {
                client.rescan().await
            } else {
                client.sync().await
            };
            started.map_err(|e| anyhow!("sync start failed: {e:?}"))?;
            rx
        };
        if rescan {
            self.refresh_snapshot(w).await;
        }

        let mut view = RoundView::default();
        let mut poll = tokio::time::interval(POLL_INTERVAL);
        poll.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut flush = tokio::time::interval(PROGRESS_FLUSH);
        flush.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Delay);
        let mut dirty = false;
        let mut stream_open = true;

        let result = loop {
            // A remove or re-import bumps the generation, retiring this round.
            if w.generation.load(Ordering::SeqCst) != generation {
                return Ok(());
            }

            tokio::select! {
                event = events.recv(), if stream_open => match event {
                    Ok(event) => {
                        self.on_event(w, event, &mut view).await;
                        dirty = true;
                    }
                    Err(RecvError::Lagged(_)) => {
                        self.reconcile(w, &mut view).await;
                        dirty = true;
                    }
                    // The sender drops when the sync task ends, and the poll arm
                    // then collects the result.
                    Err(RecvError::Closed) => stream_open = false,
                },

                // Coalesce the firehose of batch events into one snapshot per tick.
                _ = flush.tick() => {
                    if dirty {
                        self.publish_progress(w, &view).await;
                        dirty = false;
                    }
                }

                _ = poll.tick() => {
                    let report = {
                        let mut guard = w.client.lock().await;
                        match guard.as_mut() {
                            Some(client) => client.poll_sync(),
                            None => return Ok(()),
                        }
                    };
                    match report {
                        PollReport::NotReady => {}
                        PollReport::NoHandle => return Err(anyhow!("sync task missing").into()),
                        PollReport::Ready(res) => match res {
                            Ok(result) => break result,
                            Err(e) => {
                                // Mid-round failures are transport or scan trouble;
                                // chain identity was already verified this round.
                                return Err(RoundError {
                                    message: format!("sync error: {e}"),
                                    unreachable: is_unreachable(&e),
                                    wrong_chain: false,
                                })
                            }
                        },
                    }
                }
            }
        };

        if w.rescan_pending.load(Ordering::SeqCst) {
            return Ok(());
        }

        let status = self.finalize(w, u32::from(result.sync_end_height)).await;
        // The round is done, so the wallet lock is free: rebuild the cache before
        // the GUI reacts to `Finished` and refetches.
        self.refresh_snapshot(w).await;
        let _ = self.events.send(SyncEvent::Finished {
            wallet_id: w.id.clone(),
            status,
        });
        Ok(())
    }

    /// Fold one library event into the round view. Batch lifecycle events move the
    /// active list along. A committed range also emits a `BatchDone`, and a
    /// discovered transaction is looked up and forwarded. The coalesced `Progress`
    /// snapshot is pushed by the flush ticker, not here.
    async fn on_event(&self, w: &LoadedWallet, event: SequencedSyncEvent, view: &mut RoundView) {
        match event.event {
            LibSyncEvent::SessionStarted {
                sync_start_height,
                tip,
                total_sapling_outputs,
                total_orchard_outputs,
                total_ironwood_outputs,
                already_scanned_sapling_outputs,
                already_scanned_orchard_outputs,
                already_scanned_ironwood_outputs,
                ..
            } => {
                view.total_outputs = u64::from(
                    total_sapling_outputs + total_orchard_outputs + total_ironwood_outputs,
                );
                view.scanned_outputs = u64::from(
                    already_scanned_sapling_outputs
                        + already_scanned_orchard_outputs
                        + already_scanned_ironwood_outputs,
                );
                view.synced_height = u32::from(sync_start_height);
                view.chain_tip = u32::from(tip);
                // Arm the live edge from the round's true start, before any tip-first
                // batch can push synced_height past N. The crossing then fires only
                // when the scan reaches the tip at finalize, not mid-round.
                let target = w.scan_target().await;
                w.notify.seed_live(u32::from(sync_start_height), target);
                view.in_flight.clear();
                view.timing_log.clear();
                view.aggregate_log.clear();
                view.aggregate_log
                    .push_back((Instant::now(), view.scanned_outputs));
            }
            LibSyncEvent::BatchScanStarted {
                range,
                priority,
                sapling_outputs,
                orchard_outputs,
                ironwood_outputs,
            } => {
                let range = height_range(&range);
                view.in_flight.retain(|b| b.range != range);
                view.in_flight.push(Batch {
                    range,
                    priority: format!("{priority:?}"),
                    outputs: u64::from(sapling_outputs + orchard_outputs + ironwood_outputs),
                    phase: BatchPhase::Scanning,
                    phase_since: Instant::now(),
                    phase_started_ms: now_ms(),
                    waited: Duration::ZERO,
                });
            }
            LibSyncEvent::BatchScanCompleted { range } => {
                if let Some(batch) = view.live_batch(&height_range(&range)) {
                    batch.phase = BatchPhase::Waiting;
                    batch.phase_since = Instant::now();
                    batch.phase_started_ms = now_ms();
                }
            }
            LibSyncEvent::BatchCommitStarted { range } => {
                if let Some(batch) = view.live_batch(&height_range(&range)) {
                    batch.waited = batch.phase_since.elapsed();
                    batch.phase = BatchPhase::Committing;
                    batch.phase_since = Instant::now();
                    batch.phase_started_ms = now_ms();
                }
            }
            LibSyncEvent::RangeScanned {
                range,
                priority,
                sapling_outputs,
                orchard_outputs,
                ironwood_outputs,
                timing,
            } => {
                let range = height_range(&range);
                let outputs = u64::from(sapling_outputs + orchard_outputs + ironwood_outputs);
                view.scanned_outputs += outputs;
                view.synced_height = view.synced_height.max(range.end);
                view.timing_log.push_back((outputs, timing));
                if view.timing_log.len() > TIMING_WINDOW {
                    view.timing_log.pop_front();
                }
                view.aggregate_log
                    .push_back((Instant::now(), view.scanned_outputs));
                if view.aggregate_log.len() > TIMING_WINDOW {
                    view.aggregate_log.pop_front();
                }

                let waited = match view.live_batch(&range) {
                    Some(b) if matches!(b.phase, BatchPhase::Committing) => b.waited,
                    Some(b) if matches!(b.phase, BatchPhase::Waiting) => b.phase_since.elapsed(),
                    _ => Duration::ZERO,
                };
                view.in_flight.retain(|b| b.range != range);
                let _ = self.events.send(SyncEvent::BatchDone {
                    wallet_id: w.id.clone(),
                    batch: BatchSummary {
                        id: range_id(&range),
                        start: range.start,
                        end: range.end,
                        priority: format!("{priority:?}"),
                        outputs,
                        timing: to_batch_timing(&timing, waited),
                    },
                });
            }
            LibSyncEvent::TxDiscovered { txid, .. } => self.on_tx_discovered(w, txid).await,
            LibSyncEvent::Reorg { reverted_to } => {
                // A reverted batch never commits, so drop any unpaired starts.
                view.in_flight.clear();
                view.synced_height = view.synced_height.min(u32::from(reverted_to));
            }
            LibSyncEvent::TipMoved { to } => {
                view.chain_tip = view.chain_tip.max(u32::from(to));
            }
            // Advisory scheduler snapshot. The round view tracks batches, not ranges.
            LibSyncEvent::ScanPlanUpdated { .. } => {}
        }
    }

    /// Look up a freshly discovered transaction, push it to the GUI, and notify
    /// the user the first time it is seen. The persisted seen-set keeps a later
    /// round or a restart from re-notifying the same txid.
    async fn on_tx_discovered(&self, w: &LoadedWallet, txid: TxId) {
        // Fetch the summary and refreshed balance under one client lock. Funds
        // changed, so the cached balance is updated alongside.
        let (summary, counts, bal) = {
            let guard = w.client.lock().await;
            let Some(client) = guard.as_ref() else { return };
            let summary = client.transaction_summary(txid).await.ok().flatten();
            let counts = client
                .wallet()
                .read()
                .await
                .wallet_transactions
                .get(&txid)
                .map(pool_counts)
                .unwrap_or_default();
            let bal = client.account_balance(AccountId::ZERO).await.ok();
            (summary, counts, bal)
        };
        if let Some(bal) = bal {
            *w.balance.write().await = Some(map_balance(&bal));
        }
        // The event is a hint. If the summary hasn't committed yet, a later event
        // or the GUI's own refetch picks it up.
        let Some(summary) = summary else { return };

        self.on_tx_summary(w, txid, &summary, counts).await;
    }

    /// Handle an already-fetched summary: kind detection, cache upsert, event
    /// broadcast, and the per-transaction toast. Split from `on_tx_discovered` so the
    /// field extraction and downstream wiring run without a live client (the caller
    /// owns fetching the summary and refreshing the balance).
    async fn on_tx_summary(
        &self,
        w: &LoadedWallet,
        txid: TxId,
        summary: &TransactionSummary,
        counts: Vec<PoolCount>,
    ) {
        let txid = txid.to_string();
        let received = matches!(summary.kind, TransactionKind::Received);
        let kind = if received {
            TxKind::Received
        } else {
            TxKind::Sent
        };

        // Upsert into the cache so this tx's detail view resolves instantly, even
        // mid-first-sync before any snapshot refresh has run.
        {
            // A single live summary can't see which earlier notes this tx spent (that
            // needs the full set), so the exact gained − lost isn't available yet. Use
            // the fork's own per-tx delta as the interim: it keeps sends negative, so the
            // chart's backward reconstruction doesn't collapse the early history to zero
            // mid-scan the way a gained-only delta would. refresh_snapshot recomputes the
            // exact value (gained − lost, which also credits self-authored income) at the
            // end of the round. Falls back to gained-only when the fee is unknown.
            let chain = chain_of(w.meta.read().await.network);
            let mut tx = map_tx(summary, &HashMap::new(), &chain);
            tx.counts = counts;
            if let Some(delta) = summary.balance_delta() {
                tx.net_zat = delta.to_string();
            }
            let mut txs = w.txs.write().await;
            match txs.iter_mut().find(|t| t.txid == txid) {
                Some(slot) => *slot = tx,
                None => txs.insert(0, tx),
            }
        }

        let _ = self.events.send(SyncEvent::Transaction {
            wallet_id: w.id.clone(),
            txid: txid.clone(),
            kind,
            value_zat: summary.value.to_string(),
            received,
        });

        self.notify_tx(
            w,
            &txid,
            received,
            summary.value,
            summary.status.is_confirmed(),
            u32::from(summary.blockheight),
        )
        .await;
    }

    /// Decide and deliver the per-transaction toast (ADR-0006). Split from
    /// `on_tx_discovered` so the policy and delivery run without a live client (the
    /// caller owns fetching the summary). `height` is unused for an unconfirmed
    /// transaction, which always counts as live.
    ///
    /// A transaction inside the pinned Initial-scan range [birthday, N] is historical
    /// and stays silent; one at or past N, or still in the mempool, is post-import
    /// activity and notifies. Gating on the transaction's own height rather than
    /// `synced_height` is robust to pepper-sync's tip-first scan, which pushes
    /// `synced_height` past N before the older blocks are walked, so a stale
    /// transaction found after the jump would otherwise notify.
    ///
    /// The toast names the Wallet, since it can come from one that is not on
    /// screen, and its deep link carries the Wallet's id so opening it selects the
    /// right Wallet first.
    async fn notify_tx(
        &self,
        w: &LoadedWallet,
        txid: &str,
        received: bool,
        value: u64,
        confirmed: bool,
        height: u32,
    ) {
        let target = w.scan_target().await;
        let live = if confirmed { height >= target } else { true };
        if let Disposition::Notify = w.notify.classify(txid, live) {
            // Notifications off: record the txid as seen so re-enabling later doesn't
            // replay it as new, then deliver nothing.
            if !w.notifications_enabled.load(Ordering::SeqCst) {
                w.notify.mark_notified(txid);
                return;
            }
            // Discreet mode redacts the text (docs/adr/0009): a notification pops over
            // whatever is on screen, so it carries neither amount, direction nor the
            // Wallet's label. The deep link and delivery flow are unchanged.
            let (title, body) = if self.discreet.load(Ordering::SeqCst) {
                (
                    "New transaction detected".to_string(),
                    "Open Pendrake to view details.".to_string(),
                )
            } else {
                let amount = format_amount(value);
                let label = w.label().await;
                if received {
                    (
                        format!("{label}: Funds received"),
                        format!("{amount} arrived."),
                    )
                } else {
                    (format!("{label}: Funds sent"), format!("{amount} sent."))
                }
            };
            tracing::info!(id = %w.id, "new tx {txid} ({value} zat, received={received}), notifying");
            // Record the txid as notified only after delivery succeeds. A failure leaves
            // it out of the set, so a later rediscovery (at the latest, the next restart's
            // catch-up sync) tries again rather than losing it.
            let link = format!("pendrake://tx?txid={txid}&wallet={}", w.id);
            match self.notifier.notify(&title, &body, &link) {
                Ok(()) => w.notify.mark_notified(txid),
                Err(e) => {
                    tracing::warn!("notification for {txid} failed, will retry on rediscovery: {e}")
                }
            }
        }
    }

    /// On a lagged stream, rebuild the scanned count from wallet state and reset
    /// the throughput windows, since the skipped batches left no samples.
    async fn reconcile(&self, w: &LoadedWallet, view: &mut RoundView) {
        let guard = w.client.lock().await;
        if let Some(client) = guard.as_ref() {
            let wallet = client.wallet().read().await;
            if let Ok(status) = pepper_sync::sync_status(&*wallet).await {
                view.scanned_outputs = u64::from(
                    status.total_sapling_outputs_scanned
                        + status.total_orchard_outputs_scanned
                        + status.total_ironwood_outputs_scanned,
                );
                view.timing_log.clear();
                view.aggregate_log.clear();
                view.aggregate_log
                    .push_back((Instant::now(), view.scanned_outputs));
            }
        }
    }

    /// Write the overall tally into the Wallet's status and push it with the active
    /// batch list, preserving `last_synced_at` from the previous round.
    async fn publish_progress(&self, w: &LoadedWallet, view: &RoundView) {
        let status = {
            let mut guard = w.sync.write().await;
            let last_synced_at = guard.last_synced_at;
            *guard = SyncStatus {
                last_synced_at,
                ..view.status()
            };
            guard.clone()
        };
        let _ = self.events.send(SyncEvent::Progress {
            wallet_id: w.id.clone(),
            status,
            batches: view.batch_snapshot(),
        });
    }

    /// Mark the round complete at the chain tip, preserving `last_synced_at`.
    async fn finalize(&self, w: &LoadedWallet, synced_height: u32) -> SyncStatus {
        let status = {
            let mut guard = w.sync.write().await;
            guard.state = SyncState::Idle;
            guard.synced_height = synced_height;
            guard.chain_tip = guard.chain_tip.max(synced_height);
            guard.percent = 100;
            guard.last_synced_at = Some(now_secs());
            guard.clone()
        };
        self.announce_scan_complete(w, synced_height).await;
        status
    }

    /// Emit the one-time "scan finished" toast. Called at the end of a round with the
    /// height the scan actually reached, after [`NotificationPolicy::seed_live`] armed
    /// the edge at round start. Driving it off the seeded start and the true end height
    /// keeps a tip-first scan that races `synced_height` past N mid-round from firing
    /// early. A wallet that began at or past N was seeded live and never fires.
    async fn announce_scan_complete(&self, w: &LoadedWallet, synced_height: u32) {
        let target = w.scan_target().await;
        // Advance the live edge regardless, so the crossing only ever fires once even
        // if notifications were off when the scan finished.
        if w.notify.crossed_to_live(synced_height, target)
            && w.notifications_enabled.load(Ordering::SeqCst)
        {
            let label = w.label().await;
            let _ = self.notifier.notify(
                &format!("{label}: Wallet ready"),
                "Pendrake finished scanning. You'll be notified of new activity.",
                &format!("pendrake://wallet?wallet={}", w.id),
            );
        }
    }
}

fn wallet_settings() -> WalletSettings {
    WalletSettings {
        sync_config: SyncConfig {
            transparent_address_discovery: TransparentAddressDiscovery::minimal(),
            performance_level: PerformanceLevel::Medium,
            unrecognized_bundles: UnrecognizedBundlePolicy::Store,
            ..SyncConfig::default()
        },
        min_confirmations: std::num::NonZeroU32::new(1).unwrap(),
    }
}

fn height_range(range: &Range<BlockHeight>) -> Range<u32> {
    u32::from(range.start)..u32::from(range.end)
}

fn range_id(range: &Range<u32>) -> String {
    format!("{}-{}", range.start, range.end)
}

fn now_ms() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn to_batch_timing(timing: &ScanTiming, waited: Duration) -> BatchTiming {
    let commit = &timing.commit;
    BatchTiming {
        total_secs: (waited + timing.total()).as_secs_f64(),
        wait_secs: waited.as_secs_f64(),
        fetch_secs: timing.fetch.as_secs_f64(),
        decryption_secs: timing.decryption.as_secs_f64(),
        tree_secs: timing.tree.as_secs_f64(),
        commit_secs: commit.total().as_secs_f64(),
        commit: CommitBreakdown {
            checkpoints: commit.checkpoints.as_secs_f64(),
            frontiers: commit.frontiers.as_secs_f64(),
            insert_tree: commit.insert_tree.as_secs_f64(),
            spend_fetch: commit.spend_fetch.as_secs_f64(),
            spend_cpu: commit.spend_cpu.as_secs_f64(),
            cleanup: commit.cleanup.as_secs_f64(),
            other: commit.other.as_secs_f64(),
        },
    }
}

/// A user-facing amount. ZEC reads naturally for most values, but sub-0.001 ZEC
/// dust turns into a wall of leading zeros, so those show as plain zatoshis.
fn format_amount(zat: u64) -> String {
    const DUST: u64 = 100_000; // 0.001 ZEC
    if zat != 0 && zat < DUST {
        format!("{zat} zatoshis")
    } else {
        format!("{} ZEC", format_zec(zat))
    }
}

fn format_zec(zat: u64) -> String {
    let whole = zat / 100_000_000;
    let frac = zat % 100_000_000;
    if frac == 0 {
        whole.to_string()
    } else {
        format!("{whole}.{frac:08}")
            .trim_end_matches('0')
            .to_string()
    }
}

/// Fold the decoder's `Result` into the wire verdict the GUI renders inline. A
/// malformed key is an `ok` result tagged by `kind`, not a daemon error.
fn parse_ufvk_result(input: &str) -> ParseUfvkResult {
    match parse_ufvk(input) {
        Ok(identity) => ParseUfvkResult::Valid(identity),
        Err(UfvkError::Malformed(reason)) => ParseUfvkResult::Malformed { reason },
    }
}

fn revision_of(revision: AddressRevision) -> Revision {
    match revision {
        AddressRevision::R0 => Revision::R0,
        AddressRevision::R2 => Revision::R2,
    }
}

fn chain_of(network: Network) -> ChainType {
    match network {
        Network::Mainnet => ChainType::Mainnet,
        Network::Testnet => ChainType::Testnet,
        Network::Regtest => ChainType::Regtest(REGTEST_NETWORK),
    }
}

fn now_secs() -> u64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

/// Constant-time byte comparison, so re-auth doesn't leak the passphrase through
/// early-exit timing. Differing lengths short-circuit, which only reveals length.
/// The wait after the `failures`th consecutive miss: 250ms, 500ms, 1s, ... capped.
fn verify_delay(failures: u32) -> Duration {
    let doublings = failures.saturating_sub(1).min(8);
    (VERIFY_DELAY_BASE * 2u32.pow(doublings)).min(VERIFY_DELAY_MAX)
}

fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

fn pool_balance(confirmed: Option<Zatoshis>, total: Option<Zatoshis>) -> Option<PoolBalance> {
    match (confirmed, total) {
        (None, None) => None,
        _ => Some(PoolBalance {
            confirmed: confirmed.map(Zatoshis::into_u64).unwrap_or(0).to_string(),
            total: total.map(Zatoshis::into_u64).unwrap_or(0).to_string(),
        }),
    }
}

/// What one transaction consumed of the Wallet's own outputs. `inputs` lists every
/// output whose spend names the transaction, at any stage. `confirmed_zat` sums only
/// the confirmed spends, which is what the net balance delta subtracts.
#[derive(Default)]
struct Spends {
    inputs: Vec<TxInput>,
    confirmed_zat: u64,
}

/// Attribute every spent received output (across all summaries) to the transaction
/// that spent it, keyed by spending txid.
fn spends_by_tx(summaries: &TransactionSummaries) -> HashMap<String, Spends> {
    let mut spends: HashMap<String, Spends> = HashMap::new();
    for s in summaries.iter() {
        let notes = [
            (Pool::Ironwood, &s.ironwood_notes),
            (Pool::Orchard, &s.orchard_notes),
            (Pool::Sapling, &s.sapling_notes),
        ]
        .into_iter()
        .flat_map(|(pool, notes)| {
            notes
                .iter()
                .map(move |n| (pool, n.spend_status, n.value, n.output_index))
        });
        let coins = s
            .transparent_coins
            .iter()
            .map(|c| (Pool::Transparent, c.spend_summary, c.value, c.output_index));
        for (pool, status, value, output_index) in notes.chain(coins) {
            let Some(spender) = spending_txid(status) else {
                continue;
            };
            let spent = spends.entry(spender.to_string()).or_default();
            spent.inputs.push(TxInput {
                pool,
                value_zat: value.to_string(),
                txid: s.txid.to_string(),
                output_index,
            });
            if matches!(status, SpendStatus::Spent(_)) {
                spent.confirmed_zat += value;
            }
        }
    }
    spends
}

/// Count the inputs and outputs of the raw transaction in each Pool it touches.
fn pool_counts(tx: &WalletTransaction) -> Vec<PoolCount> {
    let raw = tx.transaction();
    let (vin, vout) = raw
        .transparent_bundle()
        .map_or((0, 0), |b| (b.vin.len(), b.vout.len()));
    let (pq_in, pq_out) = raw
        .pq_parts()
        .map_or((0, 0), |pq| (pq.inputs().len(), pq.outputs().len()));
    let (spends, outputs) = raw.sapling_bundle().map_or((0, 0), |b| {
        (b.shielded_spends().len(), b.shielded_outputs().len())
    });
    let orchard = raw.orchard_bundle().map_or(0, |b| b.actions().len());
    let ironwood = raw.ironwood_bundle().map_or(0, |b| b.actions().len());
    [
        (Pool::Transparent, vin, vout),
        (Pool::PqTransparent, pq_in, pq_out),
        (Pool::Ironwood, ironwood, ironwood),
        (Pool::Orchard, orchard, orchard),
        (Pool::Sapling, spends, outputs),
    ]
    .into_iter()
    .filter(|(_, inputs, outputs)| inputs + outputs > 0)
    .map(|(pool, inputs, outputs)| PoolCount {
        pool,
        inputs: inputs as u32,
        outputs: outputs as u32,
    })
    .collect()
}

fn map_tx(s: &TransactionSummary, spends: &HashMap<String, Spends>, chain: &ChainType) -> Tx {
    let confirmed = s.status.is_confirmed();
    // The net change to the wallet's balance: the value of the notes this transaction
    // creates for the wallet, minus the value of the notes it spends. Unlike `value`
    // (a display amount that nets self-transfers to ~the fee), this credits income that
    // first enters through a wallet-authored output — coinbase to self, or funds
    // shielded from an unscanned transparent input — so the reconstructed history sums
    // to the balance. Spent inputs come from each received note's spend-status,
    // attributed by `spent_by` to the transaction that spent them.
    let gained: u64 = s
        .ironwood_notes
        .iter()
        .map(|n| n.value)
        .chain(s.orchard_notes.iter().map(|n| n.value))
        .chain(s.sapling_notes.iter().map(|n| n.value))
        .chain(s.transparent_coins.iter().map(|c| c.value))
        .sum();
    let spent = spends.get(&s.txid.to_string());
    let lost = spent.map_or(0, |spent| spent.confirmed_zat);
    let net = gained as i64 - lost as i64;
    Tx {
        txid: s.txid.to_string(),
        datetime: s.datetime as u64,
        block_height: confirmed.then(|| u32::from(s.blockheight)),
        kind: match s.kind {
            TransactionKind::Received => TxKind::Received,
            TransactionKind::Sent(_) => TxKind::Sent,
        },
        send_kind: match s.kind {
            TransactionKind::Received => None,
            TransactionKind::Sent(SendType::Send) => Some(SendKind::Send),
            TransactionKind::Sent(SendType::Shield) => Some(SendKind::Shield),
            TransactionKind::Sent(SendType::SendToSelf) => Some(SendKind::SendToSelf),
            TransactionKind::Sent(SendType::PoolMove { .. }) => Some(SendKind::PoolMove),
        },
        moved_to: match s.kind {
            TransactionKind::Sent(SendType::PoolMove { to }) => Some(match to {
                WalletPool::Transparent => Pool::Transparent,
                WalletPool::PqTransparent => Pool::PqTransparent,
                WalletPool::Sapling => Pool::Sapling,
                WalletPool::Orchard => Pool::Orchard,
                WalletPool::Ironwood => Pool::Ironwood,
            }),
            _ => None,
        },
        value_zat: s.value.to_string(),
        fee_zat: s.fee.map(|fee| fee.to_string()),
        net_zat: net.to_string(),
        status: if confirmed {
            TxStatus::Confirmed
        } else {
            TxStatus::Pending
        },
        notes: map_notes(s, chain),
        unrecognized: s.unrecognized.is_some(),
        inputs: spent.map(|spent| spent.inputs.clone()).unwrap_or_default(),
        counts: Vec::new(),
    }
}

/// Treat a memo that is absent or blank as no memo, so the GUI's has-memo
/// indicator and detail view never trip on an empty Note. The original text is
/// kept intact when present, since real memos can be large formatted blocks.
fn clean_memo(memo: &Option<String>) -> Option<String> {
    memo.as_deref()
        .filter(|m| !m.trim().is_empty())
        .map(str::to_owned)
}

/// Flatten a transaction's shielded notes and transparent coins into one list the
/// GUI groups by direction. ekdromos exposes memos per Note (not per transaction)
/// across four shielded vectors; transparent coins carry value but no memo. Sent
/// outputs keep their recipient address, preferring the unified address the user
/// sent to over the per-pool receiver.
fn map_notes(s: &TransactionSummary, chain: &ChainType) -> Vec<Note> {
    let mut notes = Vec::new();

    for (pool, vec) in [
        (Pool::Ironwood, &s.ironwood_notes),
        (Pool::Orchard, &s.orchard_notes),
        (Pool::Sapling, &s.sapling_notes),
    ] {
        for n in vec {
            notes.push(Note {
                pool,
                direction: NoteDirection::Received,
                output_index: n.output_index,
                value_zat: n.value.to_string(),
                memo: clean_memo(&n.memo),
                recipient: None,
            });
        }
    }
    for c in &s.transparent_coins {
        notes.push(Note {
            pool: Pool::Transparent,
            direction: NoteDirection::Received,
            output_index: c.output_index,
            value_zat: c.value.to_string(),
            memo: None,
            recipient: None,
        });
    }

    for (pool, vec) in [
        (Pool::Ironwood, &s.outgoing_ironwood_notes),
        (Pool::Orchard, &s.outgoing_orchard_notes),
        (Pool::Sapling, &s.outgoing_sapling_notes),
    ] {
        for n in vec {
            notes.push(Note {
                pool,
                direction: NoteDirection::Sent,
                output_index: n.output_index,
                value_zat: n.value.to_string(),
                memo: clean_memo(&n.memo),
                recipient: Some(
                    n.recipient_unified_address
                        .clone()
                        .unwrap_or_else(|| n.recipient.clone()),
                ),
            });
        }
    }
    for c in &s.outgoing_transparent_coins {
        notes.push(Note {
            pool: Pool::Transparent,
            direction: NoteDirection::Sent,
            output_index: c.output_index,
            value_zat: c.value.to_string(),
            memo: None,
            recipient: Some(c.recipient.clone()),
        });
    }
    for c in &s.outgoing_pq_coins {
        notes.push(Note {
            pool: Pool::PqTransparent,
            direction: NoteDirection::Sent,
            output_index: c.output_index,
            value_zat: c.value.to_string(),
            memo: None,
            recipient: Some(default_encoding(chain, &c.recipient.address())),
        });
    }

    notes
}

/// A note to one of the Wallet's own addresses is listed two times, as Sent and as
/// Received. Keep one entry. Change keeps the Received one, which has no recipient.
/// Any other keeps the Sent one, which has the address the sender used. Such a note
/// is change when it is on the internal key scope, or when the transaction also
/// pays another party. Some wallets return change to an external address.
fn own_once(notes: Vec<Note>, internal: impl Fn(Pool, u32) -> bool) -> Vec<Note> {
    let twin = |n: &Note, direction| {
        notes.iter().any(|o| {
            o.direction == direction && o.pool == n.pool && o.output_index == n.output_index
        })
    };
    let pays_other = notes
        .iter()
        .any(|n| n.direction == NoteDirection::Sent && !twin(n, NoteDirection::Received));
    let change = |n: &Note| pays_other || internal(n.pool, n.output_index);
    let keep: Vec<bool> = notes
        .iter()
        .map(|n| match n.direction {
            NoteDirection::Sent => !(twin(n, NoteDirection::Received) && change(n)),
            NoteDirection::Received => !twin(n, NoteDirection::Sent) || change(n),
        })
        .collect();
    notes
        .into_iter()
        .zip(keep)
        .filter_map(|(note, keep)| keep.then_some(note))
        .collect()
}

/// The transaction that consumes a note, across every stage of a spend (proposed,
/// transmitted, in the mempool, or confirmed). `None` for an unspent note.
fn spending_txid(status: SpendStatus) -> Option<TxId> {
    match status {
        SpendStatus::Unspent => None,
        SpendStatus::CalculatedSpent(txid)
        | SpendStatus::TransmittedSpent(txid)
        | SpendStatus::MempoolSpent(txid)
        | SpendStatus::Spent(txid) => Some(txid),
    }
}

#[derive(Debug, Clone, Copy)]
struct ConfirmedBlock {
    height: u32,
    time: u64,
}

#[allow(clippy::too_many_arguments)]
fn map_wallet_note(
    idx: u32,
    pool: Pool,
    value: u64,
    confirmed: bool,
    height: u32,
    spend_status: SpendStatus,
    txid: &TxId,
    change: bool,
    blocks: &HashMap<String, ConfirmedBlock>,
) -> WalletNote {
    // A note in an unconfirmed transaction reads as pending whatever its spend
    // state. Only a confirmed note is either spent or spendable.
    let status = if !confirmed {
        NoteStatus::Pending
    } else if matches!(spend_status, SpendStatus::Unspent) {
        NoteStatus::Unspent
    } else {
        NoteStatus::Spent
    };
    let spent = spending_txid(spend_status).and_then(|spender| blocks.get(&spender.to_string()));
    WalletNote {
        idx,
        pool,
        value_zat: value.to_string(),
        status,
        height: confirmed.then_some(height),
        time: confirmed
            .then(|| blocks.get(&txid.to_string()).map(|b| b.time))
            .flatten(),
        txid: txid.to_string(),
        change,
        spent_height: spent.map(|b| b.height),
        spent_time: spent.map(|b| b.time),
    }
}

fn clean_label(label: &str) -> Option<String> {
    let trimmed = label.trim();
    (!trimmed.is_empty()).then(|| trimmed.chars().take(64).collect())
}

fn total_confirmed_zats(bal: &AccountBalance) -> u64 {
    [
        bal.confirmed_orchard_balance,
        bal.confirmed_sapling_balance,
        bal.confirmed_transparent_balance,
        bal.confirmed_ironwood_balance,
    ]
    .into_iter()
    .filter_map(|z| z.map(Zatoshis::into_u64))
    .sum()
}

fn map_balance(bal: &AccountBalance) -> Balance {
    Balance {
        orchard: pool_balance(bal.confirmed_orchard_balance, bal.total_orchard_balance),
        sapling: pool_balance(bal.confirmed_sapling_balance, bal.total_sapling_balance),
        transparent: pool_balance(
            bal.confirmed_transparent_balance,
            bal.total_transparent_balance,
        ),
        ironwood: pool_balance(bal.confirmed_ironwood_balance, bal.total_ironwood_balance),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::notify::NullNotifier;

    // An isolated data root under the temp dir, wiped first so a rerun starts clean.
    fn test_paths(name: &str) -> Paths {
        let root = std::env::temp_dir().join(format!("pendrake-test-{name}"));
        let _ = std::fs::remove_dir_all(&root);
        Paths::with_root(root)
    }

    // Records every delivery so a test can assert which toasts were raised.
    struct SpyNotifier(std::sync::Mutex<Vec<(String, String, String)>>);

    impl SpyNotifier {
        fn new() -> Self {
            Self(std::sync::Mutex::new(Vec::new()))
        }
        fn calls(&self) -> Vec<(String, String, String)> {
            self.0.lock().unwrap().clone()
        }
    }

    impl Notifier for SpyNotifier {
        fn notify(&self, title: &str, body: &str, deep_link: &str) -> anyhow::Result<()> {
            self.0
                .lock()
                .unwrap()
                .push((title.to_owned(), body.to_owned(), deep_link.to_owned()));
            Ok(())
        }
    }

    fn meta_with_target(target: u32) -> Meta {
        Meta {
            network: Network::Mainnet,
            indexer_uri: "https://zec.rocks:443".into(),
            import_type: ImportType::Ufvk,
            view_mode: ViewMode::Full,
            birthday_height: 0,
            scan_target_height: target,
            encrypted: false,
            fingerprint: None,
            label: None,
            notifications_enabled: true,
            fiat_enabled: false,
            discreet: false,
            anchor_height: 0,
            anchor_hash: None,
            last_balance: None,
            addresses: BTreeMap::new(),
        }
    }

    // Register a Wallet with a meta pinning the Initial-scan boundary at `target`,
    // with no live client, so the notify and cache paths run against the real
    // policy. The meta is written to disk so the registry entry matches a real one.
    async fn register(service: &WalletService, id: &str, meta: Meta) -> Arc<LoadedWallet> {
        let paths = service.paths.for_wallet(id);
        paths.ensure_dirs().unwrap();
        meta.save(&paths.meta_file).unwrap();
        let wallet = Arc::new(LoadedWallet::new(id.to_string(), paths, meta));
        service
            .wallets
            .write()
            .await
            .insert(id.to_string(), Arc::clone(&wallet));
        wallet
    }

    // A service backed by the spy with one Selected Wallet.
    async fn service_with_spy(
        name: &str,
        spy: Arc<SpyNotifier>,
        target: u32,
    ) -> (Arc<WalletService>, Arc<LoadedWallet>) {
        let service = WalletService::load(test_paths(name), spy).await.unwrap();
        let wallet = register(&service, "w1", meta_with_target(target)).await;
        service.paths.write_selected_id("w1").unwrap();
        (service, wallet)
    }

    #[tokio::test]
    async fn a_live_transaction_raises_a_movement_toast() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-live", spy.clone(), 100).await;
        // Confirmed at or past the import tip N=100: post-import activity, so it notifies.
        service
            .notify_tx(&w, "txlive", true, 42_000_000, true, 120)
            .await;
        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "w1: Funds received");
        // The title names the Wallet and the link carries its id, since the
        // transaction may belong to a Wallet that isn't on screen.
        assert_eq!(calls[0].1, "0.42 ZEC arrived.");
        assert_eq!(calls[0].2, "pendrake://tx?txid=txlive&wallet=w1");
    }

    #[tokio::test]
    async fn a_historical_transaction_stays_silent() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-historical", spy.clone(), 100).await;
        // Confirmed below N: Initial-scan history, recorded silently with no toast.
        service
            .notify_tx(&w, "txold", true, 42_000_000, true, 50)
            .await;
        assert!(spy.calls().is_empty());
    }

    #[tokio::test]
    async fn an_unconfirmed_transaction_is_live() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-mempool", spy.clone(), 100).await;
        // Mempool is live regardless of height, so a send notifies right away.
        service
            .notify_tx(&w, "txmempool", false, 10_000_000, false, 0)
            .await;
        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "w1: Funds sent");
    }

    #[tokio::test]
    async fn the_same_live_transaction_notifies_once() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-once", spy.clone(), 100).await;
        service
            .notify_tx(&w, "txdup", true, 42_000_000, true, 120)
            .await;
        service
            .notify_tx(&w, "txdup", true, 42_000_000, true, 120)
            .await;
        assert_eq!(spy.calls().len(), 1);
    }

    #[tokio::test]
    async fn notifications_off_silences_a_live_transaction() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-off", spy.clone(), 100).await;
        w.notifications_enabled.store(false, Ordering::SeqCst);
        service
            .notify_tx(&w, "txoff", true, 42_000_000, true, 120)
            .await;
        assert!(spy.calls().is_empty());
    }

    #[tokio::test]
    async fn discreet_redacts_the_live_transaction_notification() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("notify-discreet", spy.clone(), 100).await;
        service.discreet.store(true, Ordering::SeqCst);
        service
            .notify_tx(&w, "txhush", true, 42_000_000, true, 120)
            .await;
        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        // Neither amount, direction nor the Wallet's name leaks; the deep link still
        // opens the tx in the right Wallet.
        assert_eq!(calls[0].0, "New transaction detected");
        assert!(!calls[0].1.contains("ZEC"));
        assert!(!calls[0].1.contains("arrived"));
        assert!(!calls[0].1.contains("sent"));
        assert!(!calls[0].1.contains("w1"));
        assert_eq!(calls[0].2, "pendrake://tx?txid=txhush&wallet=w1");
    }

    #[tokio::test]
    async fn set_discreet_persists_to_settings() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, _) = service_with_spy("discreet-persist", spy, 100).await;

        let state = service.set_discreet(true).await.unwrap();
        assert!(state.discreet);
        // The choice survives a restart: it's in the app-wide settings file, not a
        // per-wallet meta, so it holds across wallet switches too.
        let settings = Settings::load(&service.paths.settings_file).unwrap();
        assert!(settings.discreet);
    }

    #[test]
    fn meta_without_discreet_defaults_off() {
        // A meta.json written before the field existed must load unchanged.
        let json = serde_json::json!({
            "network": "mainnet",
            "indexer_uri": "",
            "import_type": "ufvk",
            "view_mode": "full",
            "birthday_height": 0,
        });
        let meta: Meta = serde_json::from_value(json).unwrap();
        assert!(!meta.discreet);
    }

    // `summary()` pins height 1; override it so a summary can sit above or below the
    // Initial-scan target and exercise the live-vs-historical extraction.
    fn summary_at(
        txid_byte: u8,
        kind: TransactionKind,
        value: u64,
        height: u32,
    ) -> TransactionSummary {
        let mut s = summary(txid_byte, kind, value, vec![]);
        s.status = ConfirmationStatus::Confirmed(BlockHeight::from_u32(height));
        s.blockheight = BlockHeight::from_u32(height);
        s
    }

    #[tokio::test]
    async fn a_received_summary_feeds_toast_cache_and_event() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("summary-received", spy.clone(), 100).await;
        let mut events = service.events.subscribe();
        let id = txid(0x11);

        service
            .on_tx_summary(
                &w,
                id,
                &summary_at(0x11, TransactionKind::Received, 42_000_000, 120),
                Vec::new(),
            )
            .await;

        // The summary's kind, value and height flow to the movement toast.
        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "w1: Funds received");
        assert_eq!(calls[0].2, format!("pendrake://tx?txid={id}&wallet=w1"));
        // ...and to the cache the GUI reads.
        assert!(w.txs.read().await.iter().any(|t| t.txid == id.to_string()));
        // ...and to the broadcast the GUI folds in, tagged with the Wallet.
        match events.try_recv().unwrap() {
            SyncEvent::Transaction {
                wallet_id,
                txid,
                kind,
                value_zat,
                received,
            } => {
                assert_eq!(wallet_id, "w1");
                assert_eq!(txid, id.to_string());
                assert_eq!(kind, TxKind::Received);
                assert_eq!(value_zat, "42000000");
                assert!(received);
            }
            other => panic!("expected a Transaction event, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn a_sent_summary_reads_as_sent() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("summary-sent", spy.clone(), 100).await;
        let mut events = service.events.subscribe();

        service
            .on_tx_summary(
                &w,
                txid(0x22),
                &summary_at(0x22, TransactionKind::Sent(SendType::Send), 7_000_000, 120),
                Vec::new(),
            )
            .await;

        assert_eq!(spy.calls()[0].0, "w1: Funds sent");
        match events.try_recv().unwrap() {
            SyncEvent::Transaction { kind, received, .. } => {
                assert_eq!(kind, TxKind::Sent);
                assert!(!received);
            }
            other => panic!("expected a Transaction event, got {other:?}"),
        }
    }

    #[tokio::test]
    async fn a_historical_summary_updates_cache_but_stays_silent() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("summary-historical", spy.clone(), 100).await;
        let mut events = service.events.subscribe();
        let id = txid(0x33);

        // Confirmed below the target: the extracted height drives the policy's silent
        // path, yet the cache and event still update so the GUI stays consistent.
        service
            .on_tx_summary(
                &w,
                id,
                &summary_at(0x33, TransactionKind::Received, 42_000_000, 50),
                Vec::new(),
            )
            .await;

        assert!(spy.calls().is_empty());
        assert!(w.txs.read().await.iter().any(|t| t.txid == id.to_string()));
        assert!(matches!(
            events.try_recv().unwrap(),
            SyncEvent::Transaction { .. }
        ));
    }

    use lightwallet_grpc_client::chain_router::SourceError;
    use pepper_sync::error::{ServerError, SyncError};

    // The error type is generic over the wallet error; String stands in for it here,
    // since the classifier only matches on the ServerError variant.
    type TestSyncError = SyncError<String>;

    #[test]
    fn request_failed_is_unreachable() {
        let unavailable: TestSyncError =
            ServerError::RequestFailed(SourceError::Unavailable("down".into())).into();
        assert!(is_unreachable(&unavailable));

        let timeout: TestSyncError =
            ServerError::RequestFailed(SourceError::Timeout("timeout".into())).into();
        assert!(is_unreachable(&timeout));
    }

    #[test]
    fn non_connectivity_errors_are_not_unreachable() {
        // Bad data from a reachable server: the connection worked, so changing it
        // wouldn't help.
        let bad_data: TestSyncError = ServerError::InvalidSubtreeRoot.into();
        assert!(!is_unreachable(&bad_data));

        // An internal channel drop, not a transport failure to the Indexer.
        let dropped: TestSyncError = ServerError::FetcherDropped.into();
        assert!(!is_unreachable(&dropped));

        // A consensus/state error has nothing to do with reachability.
        let chain: TestSyncError = SyncError::ChainError(100, 50, 50);
        assert!(!is_unreachable(&chain));
    }

    #[tokio::test]
    async fn a_wrong_chain_round_notifies_once_and_marks_the_status() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("wrong-chain-notify", spy.clone(), 100).await;
        let failure = || RoundError {
            message: "chain mismatch".to_string(),
            unreachable: false,
            wrong_chain: true,
        };

        service.note_round_failure(&w, failure()).await;
        // The backoff loop re-reports the same episode; the user hears it once.
        service.note_round_failure(&w, failure()).await;

        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "w1: Wrong chain detected");
        assert_eq!(calls[0].2, "pendrake://settings/indexer?wallet=w1");

        let sync = w.sync.read().await;
        assert!(matches!(
            sync.state,
            SyncState::Error {
                fault: Some(SyncFault::WrongChain),
                ..
            }
        ));
    }

    #[tokio::test]
    async fn an_unreachable_round_never_raises_the_wrong_chain_alert() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w) = service_with_spy("unreachable-not-wrong-chain", spy.clone(), 100).await;

        service
            .note_round_failure(
                &w,
                RoundError {
                    message: "connection refused".to_string(),
                    unreachable: true,
                    wrong_chain: false,
                },
            )
            .await;

        let calls = spy.calls();
        assert_eq!(calls.len(), 1);
        assert_eq!(calls[0].0, "Can't reach your Indexer");
        let sync = w.sync.read().await;
        assert!(matches!(
            sync.state,
            SyncState::Error {
                fault: Some(SyncFault::Unreachable),
                ..
            }
        ));
    }

    #[tokio::test]
    async fn an_outage_notifies_once_per_indexer_however_many_wallets_share_it() {
        let spy = Arc::new(SpyNotifier::new());
        let (service, w1) = service_with_spy("unreachable-shared", spy.clone(), 100).await;
        let w2 = register(&service, "w2", meta_with_target(100)).await;
        let mut other = meta_with_target(100);
        other.indexer_uri = "https://eu.zec.rocks:443".into();
        let w3 = register(&service, "w3", other).await;
        let refused = || RoundError {
            message: "connection refused".to_string(),
            unreachable: true,
            wrong_chain: false,
        };

        service.note_round_failure(&w1, refused()).await;
        service.note_round_failure(&w2, refused()).await;
        // The same host down for two Wallets is one outage: one alert.
        assert_eq!(spy.calls().len(), 1);
        // A different Indexer is its own episode.
        service.note_round_failure(&w3, refused()).await;
        assert_eq!(spy.calls().len(), 2);
        // Each Wallet's own status still records the failure.
        let unreachable = |s: &SyncStatus| {
            matches!(
                s.state,
                SyncState::Error {
                    fault: Some(SyncFault::Unreachable),
                    ..
                }
            )
        };
        assert!(unreachable(&*w1.sync.read().await));
        assert!(unreachable(&*w2.sync.read().await));

        // A round getting through on the shared host ends the episode, so the next
        // failure there notifies again.
        service.clear_unreachable_episode(&w2).await;
        service.note_round_failure(&w1, refused()).await;
        assert_eq!(spy.calls().len(), 3);
    }

    const ANCHOR: &str = "aa11";

    fn observed(tip: u32, hash: Option<&str>) -> ChainObservation {
        ChainObservation {
            tip,
            anchor_block_hash: hash.map(str::to_string),
        }
    }

    #[test]
    fn matching_anchor_is_a_match() {
        assert_eq!(
            chain_verdict(500, Some(ANCHOR), 1000, &observed(2000, Some(ANCHOR))),
            ChainVerdict::Match
        );
    }

    #[test]
    fn a_different_hash_at_the_anchor_is_a_wrong_chain() {
        assert!(matches!(
            chain_verdict(500, Some(ANCHOR), 1000, &observed(2000, Some("bb22"))),
            ChainVerdict::WrongChain { .. }
        ));
    }

    #[test]
    fn a_chain_shorter_than_the_anchor_is_wrong() {
        // The tip decides before any hash: no need to ask for a block the server
        // can't have.
        assert!(matches!(
            chain_verdict(500, Some(ANCHOR), 1000, &observed(400, None)),
            ChainVerdict::WrongChain { .. }
        ));
    }

    #[test]
    fn a_missing_anchor_block_on_a_covering_chain_is_wrong() {
        assert!(matches!(
            chain_verdict(500, Some(ANCHOR), 1000, &observed(2000, None)),
            ChainVerdict::WrongChain { .. }
        ));
    }

    #[test]
    fn an_anchorless_wallet_within_the_margin_is_unanchored() {
        // The server trails the scan target by less than the margin: ordinary lag,
        // sync proceeds and TOFU adopts an anchor after the round.
        assert_eq!(
            chain_verdict(0, None, 1000, &observed(950, None)),
            ChainVerdict::Unanchored
        );
    }

    #[test]
    fn an_anchorless_wallet_far_behind_the_scan_target_is_wrong() {
        // Tonight's incident: the wallet synced a 3.4M-block incarnation, the
        // regenerated chain reports 251k.
        assert!(matches!(
            chain_verdict(0, None, 3_400_000, &observed(251_000, None)),
            ChainVerdict::WrongChain { .. }
        ));
    }

    #[test]
    fn the_tip_margin_boundary_is_exact() {
        // tip + MARGIN == target sits on the boundary and still passes; one block
        // further behind flips it.
        let target = 1000;
        let at_margin = target - WRONG_CHAIN_TIP_MARGIN;
        assert_eq!(
            chain_verdict(0, None, target, &observed(at_margin, None)),
            ChainVerdict::Unanchored
        );
        assert!(matches!(
            chain_verdict(0, None, target, &observed(at_margin - 1, None)),
            ChainVerdict::WrongChain { .. }
        ));
    }

    #[test]
    fn hex_lower_is_stable_lowercase() {
        assert_eq!(hex_lower(&[0x00, 0xab, 0xff, 0x01]), "00abff01");
        assert_eq!(hex_lower(&[]), "");
    }

    #[test]
    fn meta_without_anchor_fields_defaults_unanchored() {
        // A meta.json written before ADR-0010 must load unchanged.
        let json = serde_json::json!({
            "network": "mainnet",
            "indexer_uri": "",
            "import_type": "ufvk",
            "view_mode": "full",
            "birthday_height": 0,
        });
        let meta: Meta = serde_json::from_value(json).unwrap();
        assert_eq!(meta.anchor_height, 0);
        assert_eq!(meta.anchor_hash, None);
    }

    #[test]
    fn a_wrong_passphrase_waits_longer_each_time_up_to_the_cap() {
        assert_eq!(verify_delay(1), Duration::from_millis(250));
        assert_eq!(verify_delay(2), Duration::from_millis(500));
        assert_eq!(verify_delay(3), Duration::from_secs(1));
        assert_eq!(verify_delay(6), Duration::from_secs(5));
        assert_eq!(verify_delay(u32::MAX), Duration::from_secs(5));
    }

    #[tokio::test]
    async fn a_correct_passphrase_resets_the_failure_count() {
        let service = WalletService::load(test_paths("verify-reset"), Arc::new(NullNotifier))
            .await
            .unwrap();
        *service.session_passphrase.lock().await = Some(Zeroizing::new("pw".into()));

        assert!(!service.verify_passphrase("nope").await);
        assert_eq!(*service.verify_failures.lock().await, 1);
        assert!(service.verify_passphrase("pw").await);
        assert_eq!(*service.verify_failures.lock().await, 0);
    }

    #[test]
    fn ct_eq_matches_only_identical_bytes() {
        assert!(ct_eq(b"correct horse", b"correct horse"));
        assert!(ct_eq(b"", b""));
        assert!(!ct_eq(b"correct horse", b"correct mouse"));
        // Differing lengths are unequal, never a panic or a prefix match.
        assert!(!ct_eq(b"horse", b"horses"));
    }

    #[tokio::test]
    async fn verify_passphrase_checks_the_held_session_passphrase() {
        let service = WalletService::load(test_paths("verify"), Arc::new(NullNotifier))
            .await
            .unwrap();
        // Nothing held (cold daemon): every guess is rejected.
        assert!(!service.verify_passphrase("anything").await);

        *service.session_passphrase.lock().await = Some(Zeroizing::new("correct horse".into()));
        assert!(service.verify_passphrase("correct horse").await);
        assert!(!service.verify_passphrase("wrong").await);
    }

    // A real mainnet UFVK, derived from fixed entropy so the encoding is one
    // ekdromos will load rather than a structurally-valid dummy.
    fn sample_ufvk() -> String {
        use zcash_client_backend::keys::UnifiedSpendingKey;
        let usk = UnifiedSpendingKey::from_seed(&ChainType::Mainnet, &[7u8; 32], AccountId::ZERO)
            .expect("derivable seed");
        usk.to_unified_full_viewing_key()
            .encode(&ChainType::Mainnet)
            .unwrap()
    }

    #[tokio::test]
    async fn export_ufvk_refuses_a_wrong_or_unheld_passphrase() {
        let (service, _) = service_with_spy("export-auth", Arc::new(SpyNotifier::new()), 100).await;

        // Cold daemon: nothing is held, so no guess can release the key.
        let err = service.export_ufvk("w1", "anything").await.unwrap_err();
        assert!(err.to_string().contains("passphrase does not match"));

        *service.session_passphrase.lock().await = Some(Zeroizing::new("correct horse".into()));
        let err = service.export_ufvk("w1", "wrong").await.unwrap_err();
        assert!(err.to_string().contains("passphrase does not match"));

        // The right passphrase gets past the gate and fails on the closed wallet
        // instead, so the refusal above was the passphrase check and not the engine.
        let err = service
            .export_ufvk("w1", "correct horse")
            .await
            .unwrap_err();
        assert!(err.to_string().contains("not open"));
    }

    #[tokio::test]
    async fn export_ufvk_returns_the_key_the_wallet_was_built_from() {
        let (service, wallet) =
            service_with_spy("export-roundtrip", Arc::new(SpyNotifier::new()), 100).await;
        let ufvk = sample_ufvk();
        let client = LightClient::create(
            FileStore::new(wallet.paths.wallet_file()),
            ChainType::Mainnet,
            parse_indexer_uri("https://zec.rocks:443"),
            WalletConfig::Ufvk {
                ufvk: ufvk.clone(),
                birthday: Birthday::Height(419_200),
                wallet_settings: wallet_settings(),
            },
            Encryption::None,
        )
        .await
        .unwrap();
        *wallet.client.lock().await = Some(client);
        *service.session_passphrase.lock().await = Some(Zeroizing::new("correct horse".into()));

        assert_eq!(
            service.export_ufvk("w1", "correct horse").await.unwrap(),
            ufvk
        );
        assert!(ufvk.starts_with("uview1"));
    }

    // The fixtures were written by v0.0.4 (zingolib 35c73c28) for `sample_ufvk`,
    // the encrypted one with the passphrase "correct horse".
    async fn wallet_from_v004(name: &str, fixture: &[u8], encrypted: bool) -> Arc<LoadedWallet> {
        let (_, wallet) = service_with_spy(name, Arc::new(SpyNotifier::new()), 100).await;
        wallet.meta.write().await.encrypted = encrypted;
        std::fs::write(wallet.paths.wallet_dir.join("zingo-wallet.dat"), fixture).unwrap();
        wallet
    }

    async fn opened_ufvk(wallet: &LoadedWallet) -> String {
        let guard = wallet.client.lock().await;
        let client = guard.as_ref().unwrap();
        let store = client.wallet().read().await;
        UnifiedFullViewingKey::try_from(&store.unified_key_store[&AccountId::ZERO])
            .unwrap()
            .encode(&client.chain_type())
            .unwrap()
    }

    #[tokio::test]
    async fn an_encrypted_wallet_file_from_v004_still_opens() {
        let fixture = include_bytes!("../tests/fixtures/v0.0.4-encrypted.dat");
        let wallet = wallet_from_v004("v004-encrypted", fixture, true).await;

        assert!(wallet
            .open(Unlock::Passphrase("wrong".into()))
            .await
            .is_err());
        assert!(wallet.open(Unlock::Plaintext).await.is_err());
        wallet
            .open(Unlock::Passphrase("correct horse".into()))
            .await
            .unwrap();
        assert!(wallet.paths.wallet_file().ends_with("wallet/wallet.dat"));
        assert!(!wallet.paths.wallet_dir.join("zingo-wallet.dat").exists());
        assert_eq!(opened_ufvk(&wallet).await, sample_ufvk());
    }

    #[tokio::test]
    async fn a_plaintext_wallet_file_from_v004_still_opens() {
        let fixture = include_bytes!("../tests/fixtures/v0.0.4-plaintext.dat");
        let wallet = wallet_from_v004("v004-plaintext", fixture, false).await;

        wallet.open(Unlock::Plaintext).await.unwrap();
        assert_eq!(opened_ufvk(&wallet).await, sample_ufvk());
    }

    #[tokio::test]
    async fn addresses_from_before_revision_2_keep_their_form() {
        let fixture = include_bytes!("../tests/fixtures/v0.0.4-plaintext.dat");
        let (service, wallet) =
            service_with_spy("v004-revision", Arc::new(SpyNotifier::new()), 100).await;
        std::fs::write(wallet.paths.wallet_dir.join("zingo-wallet.dat"), fixture).unwrap();
        wallet.open(Unlock::Plaintext).await.unwrap();
        service.refresh_snapshot(&wallet).await;
        let shielded = |rows: &[WalletAddress]| {
            rows.iter()
                .filter(|a| a.kind == AddressKind::Unified)
                .map(|a| a.address.clone())
                .collect::<Vec<_>>()
        };
        let before = shielded(&wallet.addresses.read().await);
        assert!(!before.is_empty());
        assert!(before.iter().all(|a| a.starts_with("u1")));

        let made = service.new_address(unified("")).await.unwrap();
        assert!(made.address.starts_with("zu1"));
        let after = shielded(&wallet.addresses.read().await);
        assert_eq!(after[..before.len()], before);

        let client = wallet.client.lock().await.take().unwrap();
        client.flush().await.unwrap();
        drop(client);
        wallet.open(Unlock::Plaintext).await.unwrap();
        service.refresh_snapshot(&wallet).await;
        assert_eq!(shielded(&wallet.addresses.read().await), after);
    }

    #[tokio::test]
    async fn a_wallet_survives_a_restart_and_a_remove_wipes_it() {
        let paths = test_paths("restart-remove");
        let service = WalletService::load(paths.clone(), Arc::new(NullNotifier))
            .await
            .unwrap();
        let mut meta = meta_with_target(100);
        meta.indexer_uri = "http://127.0.0.1:1".into();
        let wallet = register(&service, "w1", meta).await;
        let file = wallet.paths.wallet_file();
        let client = LightClient::create(
            FileStore::new(wallet.paths.wallet_file()),
            ChainType::Mainnet,
            parse_indexer_uri("https://zec.rocks:443"),
            WalletConfig::Ufvk {
                ufvk: sample_ufvk(),
                birthday: Birthday::Height(419_200),
                wallet_settings: wallet_settings(),
            },
            Encryption::None,
        )
        .await
        .unwrap();
        assert!(file.exists());
        drop(client);
        drop(service);

        let service = WalletService::load(paths, Arc::new(NullNotifier))
            .await
            .unwrap();
        let wallet = service.wallet("w1").await.unwrap();
        assert!(wallet.is_open().await);
        assert_eq!(opened_ufvk(&wallet).await, sample_ufvk());

        service.remove("w1", None).await.unwrap();
        assert!(!file.exists());
    }

    async fn open_wallet(name: &str) -> (Arc<WalletService>, Arc<LoadedWallet>) {
        let (service, wallet) = service_with_spy(name, Arc::new(SpyNotifier::new()), 100).await;
        let client = LightClient::create(
            FileStore::new(wallet.paths.wallet_file()),
            ChainType::Mainnet,
            parse_indexer_uri("https://zec.rocks:443"),
            WalletConfig::Ufvk {
                ufvk: sample_ufvk(),
                birthday: Birthday::Height(419_200),
                wallet_settings: wallet_settings(),
            },
            Encryption::None,
        )
        .await
        .unwrap();
        *wallet.client.lock().await = Some(client);
        service.refresh_snapshot(&wallet).await;
        (service, wallet)
    }

    fn unified(label: &str) -> NewAddressArgs {
        NewAddressArgs {
            kind: AddressKind::Unified,
            tex: false,
            revision: AddressRevision::R2,
            label: label.into(),
        }
    }

    #[tokio::test]
    async fn a_new_unified_address_has_the_orchard_receiver_and_its_label() {
        let (service, wallet) = open_wallet("address-new-unified").await;
        let before = wallet.addresses.read().await.clone();

        let made = service.new_address(unified(" Rent ")).await.unwrap();

        assert_eq!(made.kind, AddressKind::Unified);
        assert!(before
            .iter()
            .all(|a| a.id != made.id && a.address != made.address));
        assert!(made.address.starts_with("zu1"));
        assert_eq!(made.label.as_deref(), Some("Rent"));
        let pools: Vec<_> = made.receivers.iter().map(|r| r.pool).collect();
        assert_eq!(pools, [Pool::Orchard]);
        assert_eq!(made.first_received, None);
        assert_eq!(wallet.addresses.read().await.len(), before.len() + 1);

        let saved = Meta::load(&wallet.paths.meta_file).unwrap().unwrap();
        assert_eq!(saved.addresses[&made.id].label.as_deref(), Some("Rent"));
    }

    #[tokio::test]
    async fn the_preview_is_the_address_that_is_made() {
        let (service, wallet) = open_wallet("address-preview").await;
        let count = wallet.addresses.read().await.len();

        let preview = service.preview_address().await.unwrap();
        assert_eq!(wallet.addresses.read().await.len(), count);
        let made = service
            .new_address(NewAddressArgs {
                revision: AddressRevision::R0,
                ..unified("")
            })
            .await
            .unwrap();
        assert!(made.address.starts_with("u1"));
        assert_eq!(preview.r0, Some(made.address.clone()));
        assert!(preview.r2.unwrap().starts_with("zu1"));

        let rows = service.set_address_label(&made.id, "Old").await.unwrap();
        assert!(rows.iter().any(|a| a.address == made.address));
        service.set_address_label(&made.id, "").await.unwrap();
        service.refresh_snapshot(&wallet).await;
        assert!(wallet
            .addresses
            .read()
            .await
            .iter()
            .any(|a| a.address == made.address));

        let next = service.preview_address().await.unwrap();
        let made = service.new_address(unified("")).await.unwrap();
        assert_eq!(next.r2, Some(made.address));

        let transparent = service
            .new_address(NewAddressArgs {
                kind: AddressKind::Transparent,
                ..unified("")
            })
            .await
            .unwrap();
        assert_eq!(next.transparent, Some(transparent.address));
        assert!(next.tex.unwrap().starts_with("tex1"));
    }

    #[tokio::test]
    async fn an_unpaid_transparent_address_is_named_in_place_of_a_new_one() {
        let (service, wallet) = open_wallet("address-new-transparent").await;
        let transparent = |rows: &[WalletAddress]| {
            rows.iter()
                .filter(|a| a.kind == AddressKind::Transparent)
                .cloned()
                .collect::<Vec<_>>()
        };
        let before = transparent(&wallet.addresses.read().await);
        assert_eq!(before.len(), 1);

        let made = service
            .new_address(NewAddressArgs {
                kind: AddressKind::Transparent,
                tex: true,
                revision: AddressRevision::R2,
                label: "Exchange".into(),
            })
            .await
            .unwrap();

        assert_eq!(made.id, before[0].id);
        assert!(made.tex);
        assert!(made.address.starts_with("tex1"));
        assert_eq!(made.label.as_deref(), Some("Exchange"));
        assert_eq!(transparent(&wallet.addresses.read().await).len(), 1);
    }

    #[tokio::test]
    async fn an_address_label_is_set_and_cleared() {
        let (service, wallet) = open_wallet("address-label").await;
        let id = wallet.addresses.read().await[0].id.clone();

        let rows = service.set_address_label(&id, "Till").await.unwrap();
        assert_eq!(rows[0].label.as_deref(), Some("Till"));
        let saved = Meta::load(&wallet.paths.meta_file).unwrap().unwrap();
        assert_eq!(saved.addresses[&id].label.as_deref(), Some("Till"));

        let rows = service.set_address_label(&id, "  ").await.unwrap();
        assert_eq!(rows[0].label, None);
        let saved = Meta::load(&wallet.paths.meta_file).unwrap().unwrap();
        assert!(saved.addresses.is_empty());

        service.refresh_snapshot(&wallet).await;
        assert_eq!(wallet.addresses.read().await[0].label, None);
    }

    fn cached_note() -> WalletNote {
        WalletNote {
            idx: 0,
            pool: Pool::Orchard,
            value_zat: "5000".into(),
            status: NoteStatus::Unspent,
            height: Some(10),
            time: Some(1_700_000_000),
            txid: "aa".into(),
            change: false,
            spent_height: None,
            spent_time: None,
        }
    }

    #[tokio::test]
    async fn notes_without_an_open_wallet_are_empty_not_stale() {
        let (service, w) =
            service_with_spy("notes-no-wallet", Arc::new(SpyNotifier::new()), 100).await;
        // A leftover cached row must not leak through the not-open path.
        w.notes.write().await.push(cached_note());
        assert!(service.collect_notes(&w).await.is_empty());
    }

    #[tokio::test]
    async fn get_notes_answers_an_empty_array_on_a_fresh_service() {
        let service = WalletService::load(test_paths("notes-fresh"), Arc::new(NullNotifier))
            .await
            .unwrap();
        let result = service.handle(Call::GetNotes).await.unwrap();
        assert_eq!(result, serde_json::json!([]));
    }

    #[tokio::test]
    async fn remove_takes_one_wallet_out_and_selects_the_named_next() {
        let (service, _) = service_with_spy("remove-one", Arc::new(SpyNotifier::new()), 100).await;
        register(&service, "w2", meta_with_target(100)).await;
        register(&service, "w3", meta_with_target(100)).await;
        *service.session_passphrase.lock().await = Some(Zeroizing::new("pw".into()));

        // Removing the Selected Wallet hands selection to the GUI's most recently
        // used other Wallet, and its directory is gone.
        let state = service.remove("w1", Some("w3")).await.unwrap();
        assert_eq!(state.wallet_id.as_deref(), Some("w3"));
        assert!(!service.paths.wallets_dir.join("w1").exists());
        assert!(service.wallet("w1").await.is_err());
        assert!(service.wallet("w2").await.is_ok());

        // Removing a non-Selected Wallet leaves the selection alone.
        let state = service.remove("w2", None).await.unwrap();
        assert_eq!(state.wallet_id.as_deref(), Some("w3"));

        // The last one out clears the pointer, and the passphrase survives so Add
        // wallet skips Set Password (docs/adr/0004).
        let state = service.remove("w3", None).await.unwrap();
        assert!(!state.exists);
        assert!(state.session_held);
        assert_eq!(service.paths.read_selected_id().unwrap(), None);
    }

    #[tokio::test]
    async fn remove_falls_back_to_the_first_remaining_wallet() {
        let (service, _) =
            service_with_spy("remove-fallback", Arc::new(SpyNotifier::new()), 100).await;
        register(&service, "w2", meta_with_target(100)).await;
        // A stale `select` (a Wallet that no longer exists) is ignored.
        let state = service.remove("w1", Some("gone")).await.unwrap();
        assert_eq!(state.wallet_id.as_deref(), Some("w2"));
    }

    #[tokio::test]
    async fn start_over_wipes_every_wallet_and_drops_the_passphrase() {
        let (service, _) = service_with_spy("start-over", Arc::new(SpyNotifier::new()), 100).await;
        register(&service, "w2", meta_with_target(100)).await;
        *service.session_passphrase.lock().await = Some(Zeroizing::new("pw".into()));
        service.session_locked.store(true, Ordering::SeqCst);

        service.start_over().await.unwrap();

        assert!(service.wallets.read().await.is_empty());
        assert!(!service.paths.wallets_dir.join("w1").exists());
        assert!(!service.paths.wallets_dir.join("w2").exists());
        assert!(service.session_passphrase.lock().await.is_none());
        assert!(!service.session_locked());
        assert!(!service.wallet_state().await.exists);
    }

    #[tokio::test]
    async fn select_wallet_moves_the_pointer_and_nothing_else() {
        let (service, w1) = service_with_spy("select", Arc::new(SpyNotifier::new()), 100).await;
        let w2 = register(&service, "w2", meta_with_target(100)).await;
        let before = (
            w1.generation.load(Ordering::SeqCst),
            w2.generation.load(Ordering::SeqCst),
        );

        let state = service.select_wallet("w2").await.unwrap();
        assert_eq!(state.wallet_id.as_deref(), Some("w2"));
        // Neither loop is retired: every Wallet keeps syncing across a switch.
        assert_eq!(
            before,
            (
                w1.generation.load(Ordering::SeqCst),
                w2.generation.load(Ordering::SeqCst)
            )
        );
        assert!(service.select_wallet("nope").await.is_err());
    }

    #[tokio::test]
    async fn list_wallets_marks_the_selected_one_and_carries_unavailability() {
        let (service, _) = service_with_spy("list", Arc::new(SpyNotifier::new()), 100).await;
        let w2 = register(&service, "w2", meta_with_target(100)).await;
        *w2.unavailable.write().await = Some("bad file".into());

        let list = service.list_wallets().await.unwrap();
        assert_eq!(list.len(), 2);
        assert!(list[0].selected);
        assert!(!list[1].selected);
        assert_eq!(list[1].unavailable.as_deref(), Some("bad file"));
        // Neither has an open client, so neither reports a live sync status.
        assert!(list.iter().all(|w| w.sync.is_none()));
    }

    #[tokio::test]
    async fn set_notifications_addresses_a_named_wallet_without_selecting_it() {
        let (service, w1) = service_with_spy("notif-id", Arc::new(SpyNotifier::new()), 100).await;
        let w2 = register(&service, "w2", meta_with_target(100)).await;

        let state = service.set_notifications(false, Some("w2")).await.unwrap();
        // The toggled Wallet is off; the Selected one is untouched and still the
        // Wallet the returned state describes.
        assert!(!w2.notifications_enabled.load(Ordering::SeqCst));
        assert!(w1.notifications_enabled.load(Ordering::SeqCst));
        assert_eq!(state.wallet_id.as_deref(), Some("w1"));
        assert!(state.notifications_enabled);

        // Omitting the id keeps the Selected-Wallet behaviour.
        service.set_notifications(false, None).await.unwrap();
        assert!(!w1.notifications_enabled.load(Ordering::SeqCst));

        assert!(service.set_notifications(true, Some("nope")).await.is_err());
    }

    #[tokio::test]
    async fn list_wallets_carries_each_wallets_own_settings() {
        let (service, _) = service_with_spy("notif-list", Arc::new(SpyNotifier::new()), 100).await;
        let mut other = meta_with_target(100);
        other.indexer_uri = "https://eu.zec.rocks:443".into();
        other.notifications_enabled = false;
        register(&service, "w2", other).await;

        let list = service.list_wallets().await.unwrap();
        assert!(list[0].notifications_enabled);
        assert_eq!(list[0].indexer_uri, "https://zec.rocks:443");
        assert!(!list[1].notifications_enabled);
        assert_eq!(list[1].indexer_uri, "https://eu.zec.rocks:443");
    }

    #[tokio::test]
    async fn a_wallet_whose_file_will_not_open_loads_as_unavailable() {
        // A plaintext meta with no wallet file behind it: the open fails, the entry
        // stays listed, and the daemon comes up regardless.
        let paths = test_paths("unavailable");
        paths.ensure_dirs().unwrap();
        let scoped = paths.for_wallet("broken");
        scoped.ensure_dirs().unwrap();
        meta_with_target(100).save(&scoped.meta_file).unwrap();

        let service = WalletService::load(paths, Arc::new(NullNotifier))
            .await
            .unwrap();
        let w = service.wallet("broken").await.unwrap();
        assert!(w.unavailable.read().await.is_some());
        assert!(!w.is_open().await);
        let state = service.wallet_state().await;
        assert!(state.exists);
        assert!(state.unavailable.is_some());
        assert!(!state.locked);
    }

    #[tokio::test]
    async fn load_selects_the_first_wallet_when_the_pointer_dangles() {
        let paths = test_paths("dangling");
        paths.ensure_dirs().unwrap();
        for id in ["b", "a"] {
            let scoped = paths.for_wallet(id);
            scoped.ensure_dirs().unwrap();
            let mut meta = meta_with_target(100);
            meta.encrypted = true;
            meta.save(&scoped.meta_file).unwrap();
        }
        paths.write_selected_id("gone").unwrap();

        let service = WalletService::load(paths, Arc::new(NullNotifier))
            .await
            .unwrap();
        assert_eq!(
            service.paths.read_selected_id().unwrap().as_deref(),
            Some("a")
        );
        // Encrypted Wallets wait for the Passphrase behind the Session lock.
        assert!(service.session_locked());
    }

    #[tokio::test]
    async fn lock_session_arms_gate_but_keeps_the_session_key() {
        let service = WalletService::load(test_paths("lock-session"), Arc::new(NullNotifier))
            .await
            .unwrap();
        *service.session_passphrase.lock().await = Some(Zeroizing::new("pw".into()));
        service.session_locked.store(false, Ordering::SeqCst);

        service.lock_session();

        assert!(service.session_locked());
        // The key is retained so background sync survives the lock.
        assert!(service.session_passphrase.lock().await.is_some());
    }

    #[tokio::test]
    async fn handle_gates_wallet_reads_while_locked() {
        let service = WalletService::load(test_paths("gate"), Arc::new(NullNotifier))
            .await
            .unwrap();
        service.session_locked.store(true, Ordering::SeqCst);

        // Lifecycle and auth stay available so the GUI can route and re-authenticate.
        assert!(service.handle(Call::GetWalletState).await.is_ok());
        assert!(service.handle(Call::Lock).await.is_ok());

        // Wallet reads are refused while the session is locked.
        assert!(service.handle(Call::GetBalance).await.is_err());
        assert!(service.handle(Call::GetTransactions).await.is_err());
        assert!(service.handle(Call::GetAddresses).await.is_err());
    }

    #[tokio::test]
    async fn last_subscriber_relocks_an_encrypted_session_only() {
        let service = WalletService::load(test_paths("relock-enc"), Arc::new(NullNotifier))
            .await
            .unwrap();
        service.encrypted.store(true, Ordering::SeqCst);
        service.session_locked.store(false, Ordering::SeqCst);

        // Two feeds: the first to leave is not the last, so it must not relock.
        service.subscriber_joined();
        service.subscriber_joined();
        service.subscriber_left();
        assert!(!service.session_locked());
        // The last one out relocks, so the next GUI session re-authenticates.
        service.subscriber_left();
        assert!(service.session_locked());
    }

    #[tokio::test]
    async fn last_subscriber_does_not_relock_a_plaintext_session() {
        let service = WalletService::load(test_paths("relock-plain"), Arc::new(NullNotifier))
            .await
            .unwrap();
        service.encrypted.store(false, Ordering::SeqCst);
        service.session_locked.store(false, Ordering::SeqCst);

        service.subscriber_joined();
        service.subscriber_left();
        // A plaintext wallet has no passphrase to demand, so it stays open.
        assert!(!service.session_locked());
    }

    use ekdromos::wallet::summary::data::{BasicNoteSummary, OutgoingPqCoinSummary, SendType};
    use ekdromos_common::pq::PqReceiver;
    use ekdromos_common::status::ConfirmationStatus;
    use ekdromos_common::transaction::ChainTransaction;
    use zcash_primitives::transaction::v7::{
        pq_parameters, BundleData, BundleId, BundleType, BundleVariant, Envelope, Header,
    };
    use zcash_protocol::consensus::BranchId;

    fn txid(byte: u8) -> TxId {
        TxId::from_bytes([byte; 32])
    }

    // A confirmed transaction carrying `received` orchard notes, each (value,
    // spend-status). `display` is the fork's `value` field, the signed amount the net
    // delta deliberately ignores in favour of the note flows.
    fn summary(
        txid_byte: u8,
        kind: TransactionKind,
        display: u64,
        received: Vec<(u64, SpendStatus)>,
    ) -> TransactionSummary {
        TransactionSummary {
            txid: txid(txid_byte),
            datetime: 0,
            status: ConfirmationStatus::Confirmed(BlockHeight::from_u32(1)),
            blockheight: BlockHeight::from_u32(1),
            kind,
            value: display,
            fee: None,
            zip233_amount: 0,
            unrecognized: None,
            zec_price: None,
            ironwood_notes: vec![],
            orchard_notes: received
                .into_iter()
                .enumerate()
                .map(|(i, (value, status))| {
                    BasicNoteSummary::from_parts(value, status, i as u32, None)
                })
                .collect(),
            sapling_notes: vec![],
            transparent_coins: vec![],
            outgoing_ironwood_notes: vec![],
            outgoing_orchard_notes: vec![],
            outgoing_sapling_notes: vec![],
            outgoing_transparent_coins: vec![],
            pq_coins: vec![],
            outgoing_pq_coins: vec![],
        }
    }

    fn net_of(s: &TransactionSummary, spent_by: &HashMap<String, Spends>) -> i64 {
        map_tx(s, spent_by, &ChainType::Mainnet)
            .net_zat
            .parse()
            .unwrap()
    }

    #[test]
    fn a_transaction_with_an_unknown_bundle_is_flagged() {
        let bundle = BundleId::new(BundleType::new(9), BundleVariant::V0);
        let envelope = Envelope::new(
            Header {
                consensus_branch_id: BranchId::Nu8.into(),
                expiry_height: 0,
            },
            vec![],
            vec![BundleData {
                bundle,
                data: vec![1],
            }],
            vec![],
        )
        .unwrap();
        let mut bytes = Vec::new();
        envelope.write(&mut bytes).unwrap();
        let (_, unrecognized) = ChainTransaction::read(&bytes, BranchId::Nu8)
            .unwrap()
            .into_parts();

        let mut s = summary(0xAA, TransactionKind::Received, 0, vec![]);
        assert!(!map_tx(&s, &HashMap::new(), &ChainType::Mainnet).unrecognized);
        s.unrecognized = unrecognized;
        assert!(map_tx(&s, &HashMap::new(), &ChainType::Mainnet).unrecognized);
    }

    #[test]
    fn a_post_quantum_payment_names_its_recipient() {
        let mut s = summary(0xAA, TransactionKind::Sent(SendType::Send), 5, vec![]);
        s.outgoing_pq_coins = vec![OutgoingPqCoinSummary {
            value: 5,
            recipient: PqReceiver {
                parameters: pq_parameters(0, 1).unwrap(),
                commitment: [1; 32],
            },
            output_index: 0,
        }];
        let notes = map_tx(&s, &HashMap::new(), &ChainType::Mainnet).notes;
        assert_eq!(notes.len(), 1);
        assert_eq!(notes[0].value_zat, "5");
        assert_eq!(notes[0].pool, Pool::PqTransparent);
        assert!(notes[0].recipient.as_ref().unwrap().starts_with("tu1"));
    }

    fn own_note(direction: NoteDirection, output_index: u32) -> Note {
        Note {
            pool: Pool::Orchard,
            direction,
            output_index,
            value_zat: "1".into(),
            memo: None,
            recipient: (direction == NoteDirection::Sent).then(|| "u1".to_owned()),
        }
    }

    fn kept(notes: Vec<Note>, internal: u32) -> Vec<(NoteDirection, u32)> {
        own_once(notes, |_, index| index == internal)
            .iter()
            .map(|n| (n.direction, n.output_index))
            .collect()
    }

    #[test]
    fn own_once_keeps_the_address_of_an_external_note_when_nothing_is_paid_out() {
        let notes = vec![
            own_note(NoteDirection::Received, 0),
            own_note(NoteDirection::Received, 1),
            own_note(NoteDirection::Sent, 0),
            own_note(NoteDirection::Sent, 1),
        ];

        assert_eq!(
            kept(notes, 0),
            vec![(NoteDirection::Received, 0), (NoteDirection::Sent, 1)]
        );
    }

    #[test]
    fn own_once_calls_every_own_note_change_when_another_party_is_paid() {
        let notes = vec![
            own_note(NoteDirection::Received, 1),
            own_note(NoteDirection::Sent, 1),
            own_note(NoteDirection::Sent, 2),
        ];

        assert_eq!(
            kept(notes, 0),
            vec![(NoteDirection::Received, 1), (NoteDirection::Sent, 2)]
        );
    }

    #[test]
    fn map_tx_lists_the_notes_a_transaction_consumed_at_any_spend_stage() {
        let a = summary(
            0xAA,
            TransactionKind::Received,
            150,
            vec![
                (100, SpendStatus::Spent(txid(0xBB))),
                (50, SpendStatus::MempoolSpent(txid(0xCC))),
            ],
        );
        let b = summary(0xBB, TransactionKind::Sent(SendType::Send), 100, vec![]);
        let c = summary(0xCC, TransactionKind::Sent(SendType::Send), 50, vec![]);
        let history = TransactionSummaries::new(vec![a, b, c]);
        let spends = spends_by_tx(&history);
        let txs: Vec<Tx> = history
            .iter()
            .map(|s| map_tx(s, &spends, &ChainType::Mainnet))
            .collect();

        assert!(txs[0].inputs.is_empty());
        assert_eq!(
            txs[1].inputs,
            vec![TxInput {
                pool: Pool::Orchard,
                value_zat: "100".into(),
                txid: txid(0xAA).to_string(),
                output_index: 0,
            }]
        );
        assert_eq!(txs[1].net_zat, "-100");
        assert_eq!(txs[2].inputs[0].value_zat, "50");
        assert_eq!(txs[2].inputs[0].output_index, 1);
        assert_eq!(txs[2].net_zat, "0");
    }

    #[test]
    fn map_tx_carries_the_send_kind_the_moved_to_pool_and_the_fee() {
        let none = HashMap::new();

        let received = map_tx(
            &summary(0xA1, TransactionKind::Received, 100, vec![]),
            &none,
            &ChainType::Mainnet,
        );
        assert_eq!(received.kind, TxKind::Received);
        assert_eq!(received.send_kind, None);
        assert_eq!(received.fee_zat, None);

        for (send_type, send_kind) in [
            (SendType::Send, SendKind::Send),
            (SendType::Shield, SendKind::Shield),
            (SendType::SendToSelf, SendKind::SendToSelf),
        ] {
            let tx = map_tx(
                &summary(0xA2, TransactionKind::Sent(send_type), 100, vec![]),
                &none,
                &ChainType::Mainnet,
            );
            assert_eq!(tx.kind, TxKind::Sent);
            assert_eq!(tx.send_kind, Some(send_kind));
            assert_eq!(tx.moved_to, None);
        }

        let mut moved = summary(
            0xA3,
            TransactionKind::Sent(SendType::PoolMove {
                to: WalletPool::Ironwood,
            }),
            100,
            vec![],
        );
        moved.fee = Some(10_000);
        let tx = map_tx(&moved, &none, &ChainType::Mainnet);
        assert_eq!(tx.send_kind, Some(SendKind::PoolMove));
        assert_eq!(tx.moved_to, Some(Pool::Ironwood));
        assert_eq!(tx.fee_zat.as_deref(), Some("10000"));
    }

    // The invariant the balance chart leans on: summed over the whole history, each
    // transaction's net delta equals the confirmed balance (the value of every unspent
    // received note). When it holds, the reconstructed curve ends on the headline and
    // walks back to zero.
    #[test]
    fn net_deltas_sum_to_the_unspent_balance() {
        // A receives 100, later spent by B; B keeps 30 as change and sends the rest
        // out. The only unspent note left is B's 30.
        let a = summary(
            0xAA,
            TransactionKind::Received,
            100,
            vec![(100, SpendStatus::Spent(txid(0xBB)))],
        );
        let b = summary(
            0xBB,
            TransactionKind::Sent(SendType::Send),
            70,
            vec![(30, SpendStatus::Unspent)],
        );
        let history = TransactionSummaries::new(vec![a, b]);

        let spent_by = spends_by_tx(&history);
        let total: i64 = history.iter().map(|s| net_of(s, &spent_by)).sum();
        assert_eq!(total, 30);
    }

    // A plain external receive credits the full received value: nothing of the wallet's
    // is spent, so the delta is exactly what arrived.
    #[test]
    fn external_receive_credits_the_full_value() {
        let s = summary(
            0x01,
            TransactionKind::Received,
            500,
            vec![(500, SpendStatus::Unspent)],
        );
        assert_eq!(net_of(&s, &HashMap::new()), 500);
    }

    // A send debits the spent inputs and credits only the change that returns, so its
    // delta is the negative of what left the wallet (the external payment plus fee),
    // regardless of the larger signed `display` amount.
    #[test]
    fn send_nets_change_minus_spent_inputs() {
        let funding = summary(
            0x02,
            TransactionKind::Received,
            100,
            vec![(100, SpendStatus::Spent(txid(0x03)))],
        );
        let send = summary(
            0x03,
            TransactionKind::Sent(SendType::Send),
            70,
            vec![(30, SpendStatus::Unspent)],
        );
        let history = TransactionSummaries::new(vec![funding, send.clone()]);
        let spent_by = spends_by_tx(&history);
        assert_eq!(net_of(&send, &spent_by), 30 - 100);
    }

    // The bug this delta exists to fix: income that first enters through a
    // wallet-authored output. A shield from an unscanned transparent input (or a
    // coinbase paid to the wallet's own shielded address) creates a received note with
    // no matching spent note, and the fork's signed `display` nets it to roughly the
    // fee. The note-flow delta credits the full value instead of zeroing it out.
    #[test]
    fn self_authored_inflow_is_credited_not_zeroed() {
        let shield = summary(
            0x04,
            TransactionKind::Sent(SendType::Shield),
            0,
            vec![(500, SpendStatus::Unspent)],
        );
        assert_eq!(net_of(&shield, &HashMap::new()), 500);
    }

    // The notes debug view's status rule: an unconfirmed note reads pending whatever
    // its spend state, a confirmed one is spent or spendable.
    #[test]
    fn unconfirmed_note_is_pending_with_no_height() {
        let note = map_wallet_note(
            0,
            Pool::Orchard,
            100,
            false,
            0,
            SpendStatus::Unspent,
            &txid(0x01),
            false,
            &HashMap::new(),
        );
        assert_eq!(note.status, NoteStatus::Pending);
        assert_eq!(note.height, None);
    }

    #[test]
    fn confirmed_unspent_note_is_spendable_at_its_height() {
        let note = map_wallet_note(
            0,
            Pool::Sapling,
            100,
            true,
            42,
            SpendStatus::Unspent,
            &txid(0x01),
            false,
            &HashMap::new(),
        );
        assert_eq!(note.status, NoteStatus::Unspent);
        assert_eq!(note.height, Some(42));
        assert_eq!(note.spent_height, None);
    }

    #[test]
    fn a_confirmed_spend_resolves_the_spending_block() {
        let blocks = HashMap::from([
            (
                txid(0x01).to_string(),
                ConfirmedBlock {
                    height: 42,
                    time: 1_700_000_000,
                },
            ),
            (
                txid(0x02).to_string(),
                ConfirmedBlock {
                    height: 99,
                    time: 1_700_009_000,
                },
            ),
        ]);
        let note = map_wallet_note(
            0,
            Pool::Orchard,
            100,
            true,
            42,
            SpendStatus::Spent(txid(0x02)),
            &txid(0x01),
            false,
            &blocks,
        );
        assert_eq!(note.status, NoteStatus::Spent);
        assert_eq!(note.time, Some(1_700_000_000));
        assert_eq!(note.spent_height, Some(99));
        assert_eq!(note.spent_time, Some(1_700_009_000));
    }

    // An in-flight spend (transmitted, mempool, or just calculated) marks the note
    // spent, but its spending transaction isn't confirmed, so no height is known.
    #[test]
    fn an_in_flight_spend_has_no_confirmed_height() {
        let note = map_wallet_note(
            0,
            Pool::Orchard,
            100,
            true,
            42,
            SpendStatus::MempoolSpent(txid(0x02)),
            &txid(0x01),
            false,
            &HashMap::new(),
        );
        assert_eq!(note.status, NoteStatus::Spent);
        assert_eq!(note.spent_height, None);
    }

    #[test]
    fn carries_idx_value_txid_and_change_through() {
        let note = map_wallet_note(
            7,
            Pool::Orchard,
            100,
            true,
            42,
            SpendStatus::Unspent,
            &txid(0x01),
            true,
            &HashMap::new(),
        );
        assert_eq!(note.idx, 7);
        assert_eq!(note.value_zat, "100");
        assert_eq!(note.txid, txid(0x01).to_string());
        assert!(note.change);
    }

    #[test]
    fn spending_txid_covers_every_spend_stage() {
        let spender = txid(0x05);
        assert_eq!(spending_txid(SpendStatus::Unspent), None);
        assert_eq!(
            spending_txid(SpendStatus::CalculatedSpent(spender)),
            Some(spender)
        );
        assert_eq!(
            spending_txid(SpendStatus::TransmittedSpent(spender)),
            Some(spender)
        );
        assert_eq!(
            spending_txid(SpendStatus::MempoolSpent(spender)),
            Some(spender)
        );
        assert_eq!(spending_txid(SpendStatus::Spent(spender)), Some(spender));
    }
}
