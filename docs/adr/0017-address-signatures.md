# Address signatures: sign with receive authority, verify both Claims

ekdromos can make and check off-chain signatures that tie a message to the Orchard receiver of an address. Pendrake now has a Signatures page under Addresses. It signs a text message for one of the Wallet's unified addresses, it verifies a signature against any address of the Selected Wallet's Network, and it keeps the messages the Wallet signed.

There are two Claims. A spend-authority signature proves control of the address. A receive-authority signature proves knowledge of its incoming viewing key. A Wallet is one UFVK and holds no spending key, so it signs with receive authority only. Verification uses no key, so Pendrake verifies both.

## The Claim is picked before the check

The Verify dialog asks for the Claim before it accepts the other fields. The daemon parses the signature as that Claim only, so a receive-authority signature fails when spend authority was asked for. The two text encodings have different prefixes (`ZOrchRecvSig:` and `ZOrchAddrSig:`), so the Claim could be read from the signature. That was rejected. A person who asks for proof of control and is handed a receive-authority signature would see "Valid" and would have to notice the Claim in the result.

A result names the Claim and the Network, and a valid one names Orchard, the one receiver it covers, in the colour of the Pool. An address that is not of the Network, or that has no Orchard receiver, has its own answer on the wire, so the dialog can say what to fix.

## The message

A message is text. It is signed as its UTF-8 bytes with nothing trimmed, and it is at most 8 KiB, which keeps one request inside the 64 KiB line of the IPC protocol. Files are not signed. ekdromos signs bytes, and nothing tells a verifier whether a file was signed as its bytes or as a digest. A user who needs it can sign the hex of a digest as text.

## The history

Signatures are randomized, so signing the same message again gives another signature, and the list is the only way back to an earlier one. Each Wallet has `wallets/<id>/signatures.dat` with the messages it signed, newest first. A record names the address by its id, because the encoding of a unified address can change.

A record ties an address to a message, so the file is sealed with the Passphrase, in the same envelope as the wallet file (Argon2id and XChaCha20-Poly1305, from the ekdromos encryption module). `meta.json` was rejected as the place for it, since that file is plaintext. The wallet file was not an option, because ekdromos owns its layout.

The file is opened the first time the list is asked for, and the key is derived once for that Wallet and kept in memory until the daemon stops. A Wallet from before ADR-0003 has no Passphrase and keeps the file as plain JSON, like its wallet file. The file is sealed at the next signature after a Passphrase exists.

Only signatures the Wallet made are kept. A signature that was verified for another party is not. A row of the list can be verified in place, with its fields fixed, so the user can confirm a signature before sending it.

## Considered options

Five page layouts were prototyped on the route: a table like the Addresses list, a split view with one signature shown large, a feed below a message field that is always open, groups by address with a Verify tab that checks as the user pastes, and dialogs with one question per step. The table won because it matches the Addresses page next to it. A sidebar entry for Signatures was rejected for now, since signing is an infrequent task of an address.

The Network was first shown as a badge in the Verify dialog. It is now part of the address field ("Address on Mainnet") and of the result, which is where a wrong Network matters.

## Consequences

Remove and Start over delete the history with the Wallet. A rescan does not touch it. The history is not in the wallet file, so a Wallet imported again from its UFVK starts with an empty list.

The session Passphrase is needed to open or save the list, and both calls are refused while the Session lock holds. Discreet mode hides the message, the address and the signature text of each row. The Copy signature button still works then, as an explicit action that shows nothing.

ekdromos states that the spend-authority circuit has had no independent audit. Pendrake only verifies with it. The first spend-authority check after the daemon starts builds the verifying key and takes longer than the later ones.
