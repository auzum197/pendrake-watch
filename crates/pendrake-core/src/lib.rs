//! Pendrake core over ekdromos: watch-only wallet construction, the
//! wallet-file lifecycle, the sync loop that feeds notifications, and the IPC
//! server the GUI connects to. OS notification delivery lives in the host.

mod addresses;
mod birthday;
mod ipc;
mod notify;
mod notify_policy;
mod paths;
mod price;
mod run;
mod signatures;
pub mod transport;
mod ufvk;
mod wallet_service;

pub use notify::{Notifier, NullNotifier};
pub use paths::{Meta, Paths};
pub use run::{run, Config, ServiceHandle, StartError};
pub use ufvk::{parse_ufvk, UfvkError};
pub use wallet_service::WalletService;
