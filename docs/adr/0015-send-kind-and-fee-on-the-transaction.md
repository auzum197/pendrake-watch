# A transaction carries its Send kind, its fee, its inputs and its counts

The transaction list is built from the ekdromos `TransactionSummary`, but the wire
`Tx` kept only part of it. The summary's kind was collapsed to Received or Sent, and
the fee was dropped. A Shield, a Send to self and a Pool move all showed as a Sent
arrow with a negative amount, although the Wallet's balance moved by the fee alone.

`Tx` now carries three more optional fields: `sendKind` (send, shield, sendToSelf,
poolMove), `movedTo` (the Pool a Pool move put the most value into) and `feeZat`.
`kind` is unchanged, so a Send kind is always Sent in direction and the notification
text is the same as before.

The list row draws a different icon for each Send kind, with the name as the
accessible label. The amount of a Shield, a Send to self or a Pool move has no sign,
because that value did not leave the Wallet. The detail heading uses the same name.
The CSV export writes the Send kind in its Type column.

## The detail page

The page has a fixed part and two tabs. The fixed part is what identifies the
transaction: its kind, its amount, each recipient with its Pool and value, the date,
the block and the txid. It is the same in both tabs. With more than three recipients
it shows the three largest, and Overview lists them all. Overview also has every
memo, the fee, the total, the fiat value and the block explorer link. It never
mentions change. Notes has the flow diagram, with a memo icon on each note that
carries one.

The mark at the top uses the Pools tile. One Pool shows that Pool's icon with a
direction badge, several show arrows that fan out or join, and a Shield, a Send to
self or a Pool move shows its icon from the transaction list. Under Discreet mode it
shows the direction alone, because the icon, the orange of a transparent Pool and the
heading "Moved to Ironwood" would each name a Pool.

Nothing on the page changes size after it is drawn. Both tabs are laid out in one
grid cell, so the page is as tall as the taller one. The facts, the Pool names and the
copy icon have fixed tracks, and each row has a fixed height. Two things still move
the tabs: the number of recipients, and a memo of several lines that Discreet mode
replaces with one mask, since its height would tell its length.

## The flow diagram

A small square of constant size is the transaction. One line for each input
converges on it from the left, and one line for each output leaves it to the right.
The fee is the last output, so the two sides add up. A large box as tall as the rows
was tried first, and drew more attention than the notes.

`Tx` carries two more fields for it. `inputs` lists the Wallet's own Notes and UTXOs
that the transaction consumed, found through the spend status of each earlier note.
`counts` gives the number of inputs and outputs the raw transaction holds in each
Pool.

The Wallet's own output of a Sent transaction is labelled "Change" and is at half
opacity, the same as padding, because it is the Wallet's own value that came back. An
input row opens the transaction that created it.

When the known inputs do not cover the outputs and the fee, the diagram says how much
came "from a note this wallet does not know". Such a note can be older than the
Wallet's Birthday.

The counts minus the readable rows give the inputs and outputs that are not the
Wallet's. They are Orchard or Ironwood padding, or the notes of another party, and
the Wallet cannot tell these apart. They are the expected content of a shielded
transaction, so each one is a dashed grey line with no amount and no Pool name. At most four are
drawn for each Pool on a side, and the last one carries the remaining count.

Every line has the same width. A width in proportion to the amount was rejected,
because it would show the amounts under Discreet mode. A readable line has its
Pool colour, and is grey under Discreet mode.

When the fee is known and the readable inputs equal the readable outputs plus the
fee, the other lines hold no value. They are then labelled "Padding".
In every other case they are labelled "Unreadable".

Legacy and post-quantum transparent outputs are two Pools, "Transparent" and "PQ
Transparent", each with its own colour. One Pool would hide that a payment went to
a different type of address.

## A note to the Wallet's own address

The summary lists such a note two times, as an outgoing note and as a received
note. The daemon keeps one entry, matched by Pool and output index. No address is
compared. A note is change when it is on the internal key scope, or when the
transaction also pays another party, because some wallets return change to an
external address. Change keeps the received entry. Any other keeps the outgoing entry, which has the address the sender used.
A transaction discovered mid-sync keeps both entries until the next snapshot
refresh, and the diagram then shows the outgoing one.

## Considered options

Listing ekdromos wallet events (one row per recipient or per Pool) was rejected. One
transaction would become several rows, and a row would no longer map to a txid.

Widening `kind` to five values was rejected because the notification policy and the
balance history read it as a direction.

## Consequences

The fee is absent on a Received transaction, since the Wallet cannot see the
sender's inputs. A summary read while the inputs are still unscanned has no fee
either, and the row fills it in after the next snapshot refresh. The same is true
for `inputs`, which need the full set of summaries.
