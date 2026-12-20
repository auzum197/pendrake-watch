//! Address signatures (docs/adr/0017): the check of a signature against an
//! address, and the history of the messages a Wallet signed.
//!
//! The history is one file per Wallet. It is sealed with the Passphrase in the
//! envelope of the wallet file, since a record ties an address to a message. A
//! Wallet without a Passphrase keeps it as plain JSON, like its wallet file.

use std::path::PathBuf;

use anyhow::{anyhow, Context, Result};
use ekdromos::address_signature::{
    orchard_receiver, verify_receive_authority, verify_spend_authority, ReceiveAuthoritySignature,
    ReceiverError, SpendAuthoritySignature,
};
use ekdromos::config::ChainType;
use ekdromos::wallet::encryption::{decrypt, is_encrypted, EncryptionConfig, EncryptionSession};
use pendrake_ipc::{SignatureClaim, SignatureVerdict, SignedMessage, VerifySignatureArgs};
use secrecy::SecretString;
use sha2::{Digest, Sha256};

/// The longest message the Wallet signs or checks. A request is one line of at
/// most 64 KiB, and JSON can escape one byte into six.
pub(crate) const MAX_MESSAGE_BYTES: usize = 8 * 1024;

/// Whether `args.signature` binds the message to the address under the claim.
/// The claim picks the parser, so a receive-authority signature never passes as
/// spend authority. Slow for spend authority, which checks a proof.
pub(crate) fn verdict(chain: ChainType, args: &VerifySignatureArgs) -> SignatureVerdict {
    let address = match orchard_receiver(chain, args.address.trim()) {
        Ok(address) => address,
        Err(ReceiverError::Decoding) => return SignatureVerdict::NotAnAddress,
        Err(ReceiverError::NoOrchardReceiver) => return SignatureVerdict::NoOrchardReceiver,
    };
    let message = args.message.as_bytes();
    let signature = args.signature.trim();
    let valid = match args.claim {
        SignatureClaim::Spend => signature
            .parse::<SpendAuthoritySignature>()
            .is_ok_and(|s| verify_spend_authority(chain, &address, message, &s).is_ok()),
        SignatureClaim::Receive => signature
            .parse::<ReceiveAuthoritySignature>()
            .is_ok_and(|s| verify_receive_authority(chain, &address, message, &s).is_ok()),
    };
    if valid {
        SignatureVerdict::Valid
    } else {
        SignatureVerdict::Invalid
    }
}

/// A stable id for a history record. Signatures are randomized, so two records
/// never share one.
pub(crate) fn record_id(signature: &str) -> String {
    Sha256::digest(signature.as_bytes())[..8]
        .iter()
        .map(|byte| format!("{byte:02x}"))
        .collect()
}

/// Derive the key that seals a history. This runs the key derivation, like the
/// opening of a sealed file, so both belong off the async threads.
pub(crate) fn new_session(passphrase: &str) -> Result<EncryptionSession> {
    EncryptionConfig::new(passphrase.to_owned())
        .derive()
        .map_err(|e| anyhow!("couldn't seal the signature history: {e}"))
}

/// The messages one Wallet signed, newest first.
pub(crate) struct History {
    file: PathBuf,
    session: Option<EncryptionSession>,
    signed: Vec<SignedMessage>,
}

impl History {
    pub(crate) fn open(file: PathBuf, passphrase: Option<&str>) -> Result<Self> {
        let (signed, session) = match std::fs::read(&file) {
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => (Vec::new(), None),
            Err(e) => return Err(e).context("reading the signature history"),
            Ok(bytes) if is_encrypted(&bytes) => {
                let passphrase = passphrase
                    .ok_or_else(|| anyhow!("the signature history needs the Passphrase"))?;
                let (plain, session) =
                    decrypt(&SecretString::new(passphrase.to_owned()), &bytes)
                        .map_err(|e| anyhow!("couldn't open the signature history: {e}"))?;
                (parse(&plain)?, Some(session))
            }
            Ok(bytes) => (parse(&bytes)?, None),
        };
        Ok(Self {
            file,
            session,
            signed,
        })
    }

    pub(crate) fn signed(&self) -> &[SignedMessage] {
        &self.signed
    }

    pub(crate) fn is_sealed(&self) -> bool {
        self.session.is_some()
    }

    /// Seal every later save with `session`.
    pub(crate) fn seal(&mut self, session: EncryptionSession) {
        self.session = Some(session);
    }

    /// Put a record first and save. The record is dropped again when the save
    /// fails, so the list in memory is always the one on disk.
    pub(crate) fn add(&mut self, made: SignedMessage) -> Result<()> {
        self.signed.insert(0, made);
        self.save().inspect_err(|_| {
            self.signed.remove(0);
        })
    }

    fn save(&self) -> Result<()> {
        let plain =
            serde_json::to_vec(&self.signed).context("serializing the signature history")?;
        let bytes = match &self.session {
            Some(session) => session
                .encrypt(&plain)
                .map_err(|e| anyhow!("couldn't seal the signature history: {e}"))?,
            None => plain,
        };
        let tmp = self.file.with_extension("dat.tmp");
        std::fs::write(&tmp, &bytes).context("writing the signature history")?;
        std::fs::rename(&tmp, &self.file).context("renaming the signature history")
    }
}

fn parse(bytes: &[u8]) -> Result<Vec<SignedMessage>> {
    serde_json::from_slice(bytes).context("parsing the signature history")
}

/// Whether the file at `path` is sealed. For tests of what reaches the disk.
#[cfg(test)]
pub(crate) fn sealed(path: &std::path::Path) -> bool {
    std::fs::read(path).is_ok_and(|bytes| is_encrypted(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    const P2PKH: &str = "t1VmmGiyjVNeCjxDZzg7vZmd99WyzVby9yC";

    fn check(address: &str) -> VerifySignatureArgs {
        VerifySignatureArgs {
            claim: SignatureClaim::Receive,
            address: address.into(),
            message: "hello".into(),
            signature: "not a signature".into(),
        }
    }

    fn signed(n: u64) -> SignedMessage {
        SignedMessage {
            id: record_id(&n.to_string()),
            address_id: "u0".into(),
            message: format!("message {n}"),
            signature: format!("signature {n}"),
            time: n,
        }
    }

    #[test]
    fn text_that_is_no_address_has_its_own_verdict() {
        let verdict = verdict(ChainType::Mainnet, &check("zu1nonsense"));
        assert_eq!(verdict, SignatureVerdict::NotAnAddress);
    }

    #[test]
    fn an_address_without_an_orchard_receiver_has_its_own_verdict() {
        let verdict = verdict(ChainType::Mainnet, &check(P2PKH));
        assert_eq!(verdict, SignatureVerdict::NoOrchardReceiver);
    }

    #[test]
    fn a_plain_history_is_read_back_newest_first() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("signatures.dat");

        let mut history = History::open(file.clone(), None).unwrap();
        history.add(signed(1)).unwrap();
        history.add(signed(2)).unwrap();

        assert!(!sealed(&file));
        let reopened = History::open(file, None).unwrap();
        assert_eq!(reopened.signed(), [signed(2), signed(1)]);
    }

    #[test]
    fn a_history_is_sealed_with_the_passphrase_and_opens_only_with_it() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("signatures.dat");

        let mut history = History::open(file.clone(), Some("pw")).unwrap();
        assert!(!history.is_sealed());
        history.seal(new_session("pw").unwrap());
        history.add(signed(1)).unwrap();

        assert!(sealed(&file));
        let reopened = History::open(file.clone(), Some("pw")).unwrap();
        assert_eq!(reopened.signed(), [signed(1)]);
        assert!(History::open(file.clone(), Some("wrong")).is_err());
        assert!(History::open(file, None).is_err());
    }

    #[test]
    fn a_plain_history_is_sealed_once_a_passphrase_exists() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("signatures.dat");
        History::open(file.clone(), None)
            .unwrap()
            .add(signed(1))
            .unwrap();

        let mut history = History::open(file.clone(), Some("pw")).unwrap();
        history.seal(new_session("pw").unwrap());
        history.add(signed(2)).unwrap();

        assert!(sealed(&file));
        let reopened = History::open(file, Some("pw")).unwrap();
        assert_eq!(reopened.signed(), [signed(2), signed(1)]);
    }

    #[test]
    fn a_record_that_cannot_be_saved_is_not_kept() {
        let dir = tempfile::tempdir().unwrap();
        let file = dir.path().join("missing").join("signatures.dat");

        let mut history = History::open(file, None).unwrap();

        assert!(history.add(signed(1)).is_err());
        assert!(history.signed().is_empty());
    }
}
