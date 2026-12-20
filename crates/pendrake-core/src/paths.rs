//! Filesystem layout and persisted import metadata.
//!
//! Layout:
//!
//! ```text
//! $PENDRAKE_DATA_DIR/
//!   active_wallet_id      # the Selected Wallet's id (file name kept for old installs)
//!   daemon.sock
//!   price_cache.json      # shared; public ZEC/USD only
//!   settings.json         # app-wide prefs (Discreet mode); shared
//!   wallets/
//!     mainnet.dat         # the ekdromos wallet file of every mainnet Wallet
//!     testnet.dat
//!     regtest.dat
//!     <id>/
//!       meta.json
//!       notified.json     # per-wallet seen-set
//!       signatures.dat    # the messages the wallet signed, sealed with the Passphrase
//! ```
//!
//! One ekdromos wallet file holds every Wallet of a Network (docs/adr/0016).
//! Before that each Wallet had its own file at `wallets/<id>/wallet/wallet.dat`,
//! and the wallet service merges those into the file of their Network the first
//! time it opens them. A legacy single-wallet tree (`meta.json` + `wallet/` at
//! the data root) is migrated once into `wallets/<id>/` on startup. `meta.json`
//! is plaintext and holds nothing secret; the viewing key lives only inside the
//! encrypted wallet file (docs/adr/0003).

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use anyhow::{Context, Result};
use pendrake_ipc::{ImportType, Network, ViewMode};
use serde::{Deserialize, Serialize};

const WALLET_FILE_NAME: &str = "wallet.dat";
const LEGACY_WALLET_FILE_NAME: &str = "zingo-wallet.dat";

#[derive(Clone)]
pub struct Paths {
    pub root: PathBuf,
    pub socket: PathBuf,
    /// Reconciled spot + daily price series (AUZ-83). Shared across wallets.
    pub price_cache_file: PathBuf,
    /// App-wide preferences shared across wallets (docs/adr/0009). Currently just
    /// Discreet mode, which is a viewing preference for the whole app, not a wallet.
    pub settings_file: PathBuf,
    /// `$root/wallets`.
    pub wallets_dir: PathBuf,
    /// File holding the Selected Wallet's id (one line).
    pub selected_id_file: PathBuf,
    /// Set when this `Paths` is scoped to a wallet via [`Self::for_wallet`].
    pub wallet_id: Option<String>,
    /// Directory that held the scoped wallet's own file before docs/adr/0016.
    pub wallet_dir: PathBuf,
    pub meta_file: PathBuf,
    /// Txids already notified for this wallet.
    pub notified_file: PathBuf,
    /// The messages this wallet signed (docs/adr/0017).
    pub signatures_file: PathBuf,
}

impl Paths {
    pub fn resolve() -> Result<Self> {
        // Override for tests or running several instances side by side.
        let root = match std::env::var_os("PENDRAKE_DATA_DIR") {
            Some(dir) => PathBuf::from(dir),
            None => dirs::data_dir()
                .context("could not determine OS data directory")?
                .join("pendrake-watch"),
        };
        Ok(Self::with_root(root))
    }

    pub fn with_root(root: PathBuf) -> Self {
        let wallets_dir = root.join("wallets");
        Self {
            socket: root.join("daemon.sock"),
            price_cache_file: root.join("price_cache.json"),
            settings_file: root.join("settings.json"),
            selected_id_file: root.join("active_wallet_id"),
            wallets_dir,
            wallet_id: None,
            // Placeholders until `for_wallet` / migration; legacy names kept so
            // migrate can still see the old root files.
            wallet_dir: root.join("wallet"),
            meta_file: root.join("meta.json"),
            notified_file: root.join("notified.json"),
            signatures_file: root.join("signatures.dat"),
            root,
        }
    }

    /// Scope paths to one wallet under `wallets/<id>/`.
    pub fn for_wallet(&self, id: &str) -> Self {
        let dir = self.wallets_dir.join(id);
        Self {
            wallet_id: Some(id.to_string()),
            wallet_dir: dir.join("wallet"),
            meta_file: dir.join("meta.json"),
            notified_file: dir.join("notified.json"),
            signatures_file: dir.join("signatures.dat"),
            ..self.clone()
        }
    }

    /// The ekdromos wallet file that holds every Wallet of `network`.
    pub fn engine_file(&self, network: Network) -> PathBuf {
        let name = match network {
            Network::Mainnet => "mainnet",
            Network::Testnet => "testnet",
            Network::Regtest => "regtest",
        };
        self.wallets_dir.join(name).with_extension("dat")
    }

    /// The scoped wallet's own file from before docs/adr/0016.
    pub fn legacy_wallet_file(&self) -> PathBuf {
        self.wallet_dir.join(WALLET_FILE_NAME)
    }

    /// Rename a wallet file written by v0.0.4 or earlier, which used the library's
    /// old default name. A file already at the current name is never replaced.
    pub fn migrate_wallet_file(&self) -> Result<()> {
        let legacy = self.wallet_dir.join(LEGACY_WALLET_FILE_NAME);
        let file = self.legacy_wallet_file();
        if legacy.exists() && !file.exists() {
            std::fs::rename(&legacy, &file)
                .with_context(|| format!("renaming {}", legacy.display()))?;
        }
        Ok(())
    }

    pub fn ensure_dirs(&self) -> Result<()> {
        std::fs::create_dir_all(&self.wallets_dir)
            .with_context(|| format!("creating wallets dir {}", self.wallets_dir.display()))?;
        // Wallet files, the notified-txid sets and the IPC socket all live under
        // the root, so owner-only here keeps every one of them from other users.
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&self.root, std::fs::Permissions::from_mode(0o700))
                .with_context(|| format!("restricting data dir {}", self.root.display()))?;
        }
        if let Some(id) = &self.wallet_id {
            let dir = self.wallets_dir.join(id);
            std::fs::create_dir_all(&dir)
                .with_context(|| format!("creating wallet dir {}", dir.display()))?;
        }
        Ok(())
    }

    pub fn read_selected_id(&self) -> Result<Option<String>> {
        match std::fs::read_to_string(&self.selected_id_file) {
            Ok(s) => {
                let id = s.trim();
                Ok((!id.is_empty()).then(|| id.to_string()))
            }
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e).context("reading the selected wallet id"),
        }
    }

    pub fn write_selected_id(&self, id: &str) -> Result<()> {
        std::fs::write(&self.selected_id_file, id.as_bytes())
            .context("writing the selected wallet id")?;
        Ok(())
    }

    pub fn clear_selected_id(&self) -> Result<()> {
        match std::fs::remove_file(&self.selected_id_file) {
            Ok(()) => Ok(()),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(()),
            Err(e) => Err(e).context("clearing the selected wallet id"),
        }
    }

    pub fn list_wallet_ids(&self) -> Result<Vec<String>> {
        let mut ids = Vec::new();
        let entries = match std::fs::read_dir(&self.wallets_dir) {
            Ok(e) => e,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(ids),
            Err(e) => return Err(e).context("reading wallets dir"),
        };
        for entry in entries {
            let entry = entry?;
            if entry.file_type()?.is_dir() {
                ids.push(entry.file_name().to_string_lossy().into_owned());
            }
        }
        ids.sort();
        Ok(ids)
    }

    /// Move a legacy root-level wallet into `wallets/<id>/` once.
    ///
    /// Returns the new wallet id when a migration ran.
    pub fn migrate_legacy_if_needed(&self) -> Result<Option<String>> {
        let legacy_meta = self.root.join("meta.json");
        if !legacy_meta.exists() {
            return Ok(None);
        }
        // Already on the multi-wallet layout.
        if self.read_selected_id()?.is_some() {
            return Ok(None);
        }
        let meta =
            Meta::load(&legacy_meta)?.context("legacy meta.json missing after exists check")?;
        let id = meta
            .fingerprint
            .clone()
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "default".to_string());
        let dest = self.for_wallet(&id);
        std::fs::create_dir_all(self.wallets_dir.join(&id))
            .with_context(|| format!("creating {}", self.wallets_dir.join(&id).display()))?;
        let legacy_wallet = self.root.join("wallet");
        if legacy_wallet.exists() {
            std::fs::rename(&legacy_wallet, &dest.wallet_dir)
                .with_context(|| "moving legacy wallet/")?;
        }
        std::fs::rename(&legacy_meta, &dest.meta_file)
            .with_context(|| "moving legacy meta.json")?;
        let legacy_notified = self.root.join("notified.json");
        if legacy_notified.exists() {
            let _ = std::fs::rename(&legacy_notified, &dest.notified_file);
        }
        self.write_selected_id(&id)?;
        tracing::info!(%id, "migrated legacy wallet into wallets/<id>");
        Ok(Some(id))
    }

    /// The IPC endpoint the server binds and clients connect to: the `socket` path
    /// on Unix, a named pipe on Windows. Derived from `root` so a
    /// `PENDRAKE_DATA_DIR` override keeps client and daemon in agreement.
    pub fn endpoint(&self) -> String {
        crate::transport::endpoint(&self.root)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Meta {
    pub network: Network,
    pub indexer_uri: String,
    pub import_type: ImportType,
    pub view_mode: ViewMode,
    pub birthday_height: u32,
    /// ADR-0006: the chain tip pinned at import, the end of the Initial scan. While
    /// `synced_height` is below it, detections are silent. Defaults 0 for a wallet
    /// imported before this existed, so it reads as already-live and always notifies,
    /// matching the prior behavior.
    #[serde(default)]
    pub scan_target_height: u32,
    /// Whether the wallet file is encrypted at rest. Defaults false so a wallet
    /// imported before encryption existed still loads as plaintext.
    #[serde(default)]
    pub encrypted: bool,
    /// The UFVK's fingerprint, seeding the Wallet's LifeHash. Persisted at import so
    /// the GUI can render the current Wallet's identity (the Settings danger zone,
    /// the Replace modal) without re-deriving it. `None` for a wallet imported
    /// before this was tracked.
    #[serde(default)]
    pub fingerprint: Option<String>,
    /// Optional user-facing name for the wallet switcher. Plaintext in meta.json
    /// (not secret); the GUI masks it when Discreet mode is on. Empty / unset falls
    /// back to a short fingerprint in listWallets.
    #[serde(default)]
    pub label: Option<String>,
    /// Whether transaction and scan-complete notifications fire, toggled from
    /// Settings. Defaults true so a wallet imported before this existed keeps
    /// notifying, matching the prior always-on behavior.
    #[serde(default = "default_true")]
    pub notifications_enabled: bool,
    /// Whether the user has consented to fiat price display (docs/adr/0008). Defaults false
    /// so a wallet imported before this existed stays private until the user opts in.
    #[serde(default)]
    pub fiat_enabled: bool,
    /// Whether Discreet mode is on: the GUI masks amounts, dates, and identifiers, and
    /// the daemon redacts new-transaction notifications (docs/adr/0009). Defaults false
    /// so a meta.json written before this existed loads unchanged.
    #[serde(default)]
    pub discreet: bool,
    /// The Anchor's height: `min(birthday, tip-at-import)` clamped to ≥1, recorded at
    /// import (docs/adr/0010). 0 means no anchor was recorded (a wallet imported
    /// before this existed); the sync loop adopts one after its next good round.
    #[serde(default)]
    pub anchor_height: u32,
    /// The Anchor: hex of the block hash at `anchor_height`, the Wallet's proof of
    /// which chain incarnation it synced. Verified against the Indexer before every
    /// sync round; a mismatch refuses to sync (docs/adr/0010).
    #[serde(default)]
    pub anchor_hash: Option<String>,
    /// The last-synced confirmed balance in zatoshis, cached so the switcher can show a
    /// Wallet's balance while it is locked or Unavailable. Refreshed whenever the
    /// Wallet's snapshot rebuilds. `None` until a Wallet has synced once since this
    /// was tracked.
    #[serde(default)]
    pub last_balance: Option<u64>,
    /// The user's name for an address and how it is shown, keyed by the address's
    /// id. Plaintext like `label`. The wallet library keeps neither, so they live
    /// here and are lost with the Wallet on Remove.
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub addresses: BTreeMap<String, AddressMeta>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AddressMeta {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// Show a transparent address in its TEX encoding (ZIP 320).
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub tex: bool,
}

impl AddressMeta {
    pub fn is_empty(&self) -> bool {
        self.label.is_none() && !self.tex
    }
}

fn default_true() -> bool {
    true
}

impl Meta {
    pub fn load(path: &Path) -> Result<Option<Self>> {
        match std::fs::read(path) {
            Ok(bytes) => Ok(Some(
                serde_json::from_slice(&bytes).context("parsing meta.json")?,
            )),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e).context("reading meta.json"),
        }
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self).context("serializing meta.json")?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, &bytes).context("writing meta.json.tmp")?;
        std::fs::rename(&tmp, path).context("renaming meta.json")?;
        Ok(())
    }
}

/// App-wide preferences held at the data root, shared by every wallet. Discreet
/// mode is a viewing choice for the whole app (docs/adr/0009), so it lives here
/// rather than in per-wallet meta and survives switching wallets.
#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Settings {
    #[serde(default)]
    pub discreet: bool,
}

impl Settings {
    /// Read settings.json, or the defaults when it doesn't exist yet.
    pub fn load(path: &Path) -> Result<Self> {
        match std::fs::read(path) {
            Ok(bytes) => serde_json::from_slice(&bytes).context("parsing settings.json"),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(Self::default()),
            Err(e) => Err(e).context("reading settings.json"),
        }
    }

    pub fn save(&self, path: &Path) -> Result<()> {
        let bytes = serde_json::to_vec_pretty(self).context("serializing settings.json")?;
        let tmp = path.with_extension("json.tmp");
        std::fs::write(&tmp, &bytes).context("writing settings.json.tmp")?;
        std::fs::rename(&tmp, path).context("renaming settings.json")?;
        Ok(())
    }
}

#[cfg(all(test, unix))]
mod tests {
    use std::os::unix::fs::PermissionsExt;

    use super::Paths;

    #[test]
    fn a_legacy_wallet_file_is_renamed_once_and_never_replaces_a_current_one() {
        let dir = tempfile::tempdir().unwrap();
        let paths = Paths::with_root(dir.path().to_path_buf()).for_wallet("w1");
        std::fs::create_dir_all(&paths.wallet_dir).unwrap();
        let legacy = paths.wallet_dir.join("zingo-wallet.dat");

        std::fs::write(&legacy, b"old").unwrap();
        paths.migrate_wallet_file().unwrap();
        assert!(!legacy.exists());
        assert_eq!(std::fs::read(paths.legacy_wallet_file()).unwrap(), b"old");

        std::fs::write(&legacy, b"stray").unwrap();
        paths.migrate_wallet_file().unwrap();
        assert!(legacy.exists());
        assert_eq!(std::fs::read(paths.legacy_wallet_file()).unwrap(), b"old");
    }

    #[test]
    fn the_data_dir_is_owner_only() {
        let root = std::env::temp_dir().join("pendrake-test-data-dir-mode");
        let _ = std::fs::remove_dir_all(&root);
        let paths = Paths::with_root(root.clone());
        paths.ensure_dirs().unwrap();
        let mode = std::fs::metadata(&root).unwrap().permissions().mode() & 0o777;
        assert_eq!(mode, 0o700);
    }
}
