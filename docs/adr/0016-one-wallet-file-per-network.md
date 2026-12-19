# One wallet file per Network, shared by its Wallets

Every Wallet of a Network lives in one ekdromos wallet file, `wallets/<network>.dat`, which the daemon opens as one client with one sync loop. ADR-0001 gave each Wallet its own file and accepted one sync loop per Wallet as the cost. ekdromos has since grown wallets inside a client: each has its own keys, addresses, balance and transactions, and the client shares the blocks, the note commitment trees and the sync between them. That removes the three reasons ADR-0001 gave. The unit inside the file is now called a wallet in the library too, removal is a library operation, and every note and coin carries the ID of its wallet. What the shared file buys is one download and one scan of each block for all Wallets of a Network, one set of trees in memory, and one key derivation at unlock.

The Fingerprint is still how every IPC message, deep link and `wallets/<id>/meta.json` names a Wallet. The ID a Wallet has inside the client is found at open, by the fingerprint of each viewing key in the file, and is kept in memory only.

Wallet files from before this decision are merged the first time the daemon can read them, at load for a plaintext store and at unlock for an encrypted one. The merge is `LightClientBuilder::merge_stores`, which keeps the scanned data of every input. The merged file is written beside its target, renamed into place, and only then are the old files deleted. A file that does not merge, because another passphrase encrypts it or it holds another chain, is left where it is and its Wallet becomes Unavailable. A Passphrase that opens none of the encrypted files merges nothing, so a plaintext file in the same Network cannot make a wrong Passphrase pass.

## Considered Options

Importing each UFVK again into one file was the first plan, since `import_ufvk` existed before the merge did. It was rejected because every Wallet would scan again from its Birthday. One file for all Networks is not possible, because a client has one chain. Writing the client's wallet ID into `meta.json` was rejected: a merge and a rescan both change IDs, and two files that must agree can disagree after a crash. Opening the plaintext Wallets of a mixed store at load, as before, was rejected because the merge would then need two steps and the first would run without a check of the Passphrase.

## Consequences

The Indexer belongs to the Network. Every Wallet of a Network syncs against the same one, and a change from Settings, or from the import of another Wallet of that Network, applies to all of them. Each `meta.json` still carries the value. Where the metas of old Wallets disagree, the Selected Wallet's Indexer is taken, else that of the first Wallet.

Sync status is still reported per Wallet. The Wallets that were scanned together share the progress of a round. A Wallet that joins a file later is behind the others: ekdromos scans the blocks from its Birthday for it alone once the others are at the tip, and it reports those blocks as its progress while the others read as synced. A failed round marks every Wallet of the Network. A wrong chain is notified once, for the Wallet whose Anchor the Indexer does not carry.

Rescan of one Wallet among several takes it out of the client and puts it back with its keys and addresses, so the others keep their scanned data. Rescan of the only Wallet of a file clears the file as before. Remove takes the Wallet out of the file, and the file is deleted with the last Wallet of its Network.

A file that cannot be read makes every Wallet of its Network Unavailable, where one bad file used to cost one Wallet. No Wallet can be imported into that Network until those are removed. A plaintext Wallet from before ADR-0003 that shares a Network with encrypted ones now waits for the Passphrase, and the merged file is encrypted. An import into a plaintext file encrypts it.

Two UFVKs that share a key cannot be in one file, because the library refuses the second one. Each used to have its own file. The import of the second is now refused, and an old file of that kind does not merge.

An earlier Pendrake cannot read the new layout, and the old files are gone after the merge. ADR-0012 said one sync loop and one shard tree per Wallet. Both are now per Network.

Onboarding still asks for an Indexer when a Wallet is added to a Network that already has one. The answer changes the Indexer of that Network.
