//! The rows of the Addresses view: each address the Wallet gives out, the
//! receivers it carries, how many payments each receiver took, and when the
//! first one confirmed. A receipt is matched to an address by its recipient, so
//! change never counts: it goes to an internal address that is in no row.

use pendrake_ipc::{AddressKind, AddressReceiver, Pool, WalletAddress};
use zcash_address::{ConversionError, ToAddress, TryFromAddress, ZcashAddress};
use zcash_protocol::consensus::NetworkType;

use crate::paths::AddressMeta;

/// One received output: who it paid, the transaction that carried it, and the
/// time of the block it confirmed in, absent while it is still in the mempool.
pub(crate) struct Receipt<R> {
    pub recipient: R,
    pub txid: String,
    pub time: Option<u64>,
}

pub(crate) struct Tally {
    receiver: AddressReceiver,
    first: Option<u64>,
    txids: Vec<String>,
}

impl Tally {
    pub(crate) fn closing_at(mut self, height: Option<u32>) -> Self {
        self.receiver.closes_at = height;
        self
    }
}

pub(crate) fn tally<R: PartialEq>(pool: Pool, recipient: &R, receipts: &[Receipt<R>]) -> Tally {
    let paid = || receipts.iter().filter(|r| r.recipient == *recipient);
    Tally {
        receiver: AddressReceiver {
            pool,
            received: paid().count() as u32,
            closes_at: None,
        },
        first: paid().filter_map(|r| r.time).min(),
        txids: paid().map(|r| r.txid.clone()).collect(),
    }
}

/// The id an address keeps for the life of the Wallet: its kind and its index in
/// the wallet library. The encoded string is no id, since a unified address is
/// re-encoded when sync finds a payment to a receiver it did not hold.
pub(crate) fn address_id(kind: AddressKind, index: u32) -> String {
    match kind {
        AddressKind::Unified => format!("u{index}"),
        AddressKind::Transparent => format!("t{index}"),
    }
}

/// The id of a post-quantum address, from its key index.
pub(crate) fn pq_address_id(key_index: u32) -> String {
    format!("q{key_index}")
}

pub(crate) fn row(
    kind: AddressKind,
    id: String,
    address: String,
    meta: Option<&AddressMeta>,
    tallies: Vec<Tally>,
) -> WalletAddress {
    let tex = meta.filter(|m| m.tex).and_then(|_| tex_encoding(&address));
    let mut txids: Vec<_> = tallies.iter().flat_map(|t| &t.txids).cloned().collect();
    txids.sort_unstable();
    txids.dedup();
    WalletAddress {
        id,
        kind,
        label: meta.and_then(|m| m.label.clone()),
        tex: tex.is_some(),
        post_quantum: false,
        address: tex.unwrap_or(address),
        first_received: tallies.iter().filter_map(|t| t.first).min(),
        txids,
        receivers: tallies.into_iter().map(|t| t.receiver).collect(),
    }
}

struct PublicKeyHash {
    network: NetworkType,
    hash: [u8; 20],
}

impl TryFromAddress for PublicKeyHash {
    type Error = ();

    fn try_from_transparent_p2pkh(
        network: NetworkType,
        hash: [u8; 20],
    ) -> Result<Self, ConversionError<Self::Error>> {
        Ok(Self { network, hash })
    }
}

/// The TEX form of a transparent P2PKH address (ZIP 320): the same key hash in an
/// encoding that tells the sender to pay from transparent funds only.
pub(crate) fn tex_encoding(address: &str) -> Option<String> {
    let parsed: ZcashAddress = address.parse().ok()?;
    let PublicKeyHash { network, hash } = parsed.convert().ok()?;
    Some(ZcashAddress::from_tex(network, hash).encode())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn receipt(recipient: &'static str, time: Option<u64>) -> Receipt<&'static str> {
        paid_in(recipient, "aa", time)
    }

    fn paid_in(recipient: &'static str, txid: &str, time: Option<u64>) -> Receipt<&'static str> {
        Receipt {
            recipient,
            txid: txid.into(),
            time,
        }
    }

    fn plain(kind: AddressKind, address: &str, tallies: Vec<Tally>) -> WalletAddress {
        row(kind, address_id(kind, 0), address.into(), None, tallies)
    }

    #[test]
    fn a_receiver_counts_only_the_payments_made_to_it() {
        let receipts = [
            receipt("a", Some(30)),
            receipt("b", Some(10)),
            receipt("a", Some(20)),
        ];
        let t = tally(Pool::Orchard, &"a", &receipts);
        assert_eq!(t.receiver.received, 2);
        assert_eq!(t.first, Some(20));
    }

    #[test]
    fn a_pending_payment_counts_but_sets_no_first_received_time() {
        let t = tally(Pool::Sapling, &"a", &[receipt("a", None)]);
        assert_eq!(t.receiver.received, 1);
        assert_eq!(t.first, None);
    }

    #[test]
    fn a_receiver_of_a_closing_pool_carries_the_height() {
        let sapling = tally(Pool::Sapling, &"s", &[]).closing_at(Some(3_685_000));
        let address = plain(AddressKind::Unified, "u1x", vec![sapling]);
        assert_eq!(address.receivers[0].closes_at, Some(3_685_000));
    }

    #[test]
    fn an_address_takes_the_earliest_time_across_its_receivers() {
        let orchard = tally(Pool::Orchard, &"o", &[receipt("o", Some(50))]);
        let sapling = tally(Pool::Sapling, &"s", &[receipt("s", Some(40))]);
        let address = plain(AddressKind::Unified, "u1x", vec![orchard, sapling]);
        assert_eq!(address.first_received, Some(40));
        assert_eq!(address.receivers.len(), 2);
    }

    #[test]
    fn an_address_lists_each_transaction_that_paid_it_once() {
        let orchard = tally(
            Pool::Orchard,
            &"o",
            &[
                paid_in("o", "bb", Some(50)),
                paid_in("o", "bb", Some(50)),
                paid_in("other", "dd", Some(60)),
            ],
        );
        let sapling = tally(
            Pool::Sapling,
            &"s",
            &[paid_in("s", "bb", Some(50)), paid_in("s", "cc", None)],
        );
        let address = plain(AddressKind::Unified, "u1x", vec![orchard, sapling]);
        assert_eq!(address.txids, ["bb", "cc"]);
    }

    #[test]
    fn an_address_that_was_never_paid_has_no_first_received_time() {
        let unused = tally(Pool::Transparent, &"t", &[receipt("other", Some(5))]);
        let address = plain(AddressKind::Transparent, "t1x", vec![unused]);
        assert_eq!(address.first_received, None);
        assert_eq!(address.receivers[0].received, 0);
    }

    const P2PKH: &str = "t1VmmGiyjVNeCjxDZzg7vZmd99WyzVby9yC";
    const TEX: &str = "tex1s2rt77ggv6q989lr49rkgzmh5slsksa9khdgte";

    #[test]
    fn a_transparent_address_has_the_tex_form_of_zip_320() {
        assert_eq!(tex_encoding(P2PKH).as_deref(), Some(TEX));
    }

    #[test]
    fn a_shielded_address_has_no_tex_form() {
        assert_eq!(tex_encoding("not an address"), None);
    }

    #[test]
    fn a_row_shows_the_tex_form_and_the_label_from_its_meta() {
        let meta = AddressMeta {
            label: Some("Exchange".into()),
            tex: true,
            ..AddressMeta::default()
        };
        let address = row(
            AddressKind::Transparent,
            address_id(AddressKind::Transparent, 3),
            P2PKH.into(),
            Some(&meta),
            Vec::new(),
        );
        assert_eq!(address.id, "t3");
        assert_eq!(address.address, TEX);
        assert!(address.tex);
        assert_eq!(address.label.as_deref(), Some("Exchange"));
    }

    #[test]
    fn a_row_without_meta_keeps_its_plain_address() {
        let address = plain(AddressKind::Transparent, P2PKH, Vec::new());
        assert_eq!(address.address, P2PKH);
        assert!(!address.tex);
        assert_eq!(address.label, None);
    }
}
