# Old Key Tax

**Holder rewards for X Layer coins that pay upgraded wallets in full and old-key wallets half.** A coin creator sends part of the coin's fees to Old Key Tax. Every day the fees are shared among holders. When a holder claims, the contract asks X Layer's own record whether that wallet has switched off its old (ECDSA) key. Upgraded: full share plus a bonus. Still on the old key: half, and the other half goes to upgraded wallets. Nobody deposits anything.

Built for the **X Layer × Pump.fun Post-Quantum Ecosystem Hackathon**, solo, by [@Tajudeen](https://x.com/Tajudeen).

**Real result:** on X Layer mainnet, a daily list approved by a post-quantum SLH-DSA signature paid a wallet still on the old key exactly half of its share ([claim 0x8190…0139](https://web3.okx.com/explorer/x-layer/tx/0x8190517c5a04853f939e0547dd23bba573ebe5835ff606ba1b913b09ca2b0139)).

| So far | |
|---|---|
| Contract on mainnet | [`0x662e…7549`](https://web3.okx.com/explorer/x-layer/address/0x662efd1e34b744d7a28eea3d74fbdfdb758b7549) |
| Wallets that switched off their old key in an 8-hour window (30 Dec), read from EoaPolicy | 50 (1 switched back) |
| Real X Layer coin with a post-quantum signed reward list | [`0xdA4d…5321`](https://web3.okx.com/explorer/x-layer/token/0xdA4d8cee8495b30587054227A2C5f9632d7E5321): 3,943 transfers read, 8 real holders listed, 2 pools left out ([list tx](https://web3.okx.com/explorer/x-layer/tx/0x0667807f3d4e4d811969df9adaf20fab78f7d924728b615737f50f89febf0a62)) |
| Cheating attempts refused by the live contract | 9 of 9 |
| Automated tests | 22 passing |

**Try it (no wallet needed):** [check any wallet](https://k58v2hbzkk-del.github.io/old-key-tax/) · [try to cheat it](https://k58v2hbzkk-del.github.io/old-key-tax/cheat/) · [check X Layer's quantum-safe verifier yourself](https://k58v2hbzkk-del.github.io/old-key-tax/pq-check/) · [count a coin's holders](https://k58v2hbzkk-del.github.io/old-key-tax/count/)

## For judges

| Criterion | What we did | Proof |
|---|---|---|
| **Post-quantum integration** | 1) Every claim reads X Layer's **EoaPolicy** (`isEoaSignDisabled`) on-chain and decides full or half from it. 2) Daily lists count only with an **SLH-DSA-SHA2-128s** signature made with OKX's `xlayer-pqc` SDK and checked by X Layer's verifier precompile `0x786c…0101`; no ECDSA key can post a list. 3) After the first key is set, only the current post-quantum key can hand over to a new one, so the owner's ECDSA wallet cannot take over. 4) Holders of X Layer's post-quantum badge **PQSBT** (`0xb6cf…db04`, found in the PQ Future launchpad's code, which gates on it) count 10% more in the daily share. | [pq claim](https://web3.okx.com/explorer/x-layer/tx/0x8190517c5a04853f939e0547dd23bba573ebe5835ff606ba1b913b09ca2b0139) · [pq-signed list](https://web3.okx.com/explorer/x-layer/tx/0xb7e94edfd2eaa3a1a7605753f4d774bef2ab7c01985aa08cbb9e21f34dfbb395) · [verifier check page](https://k58v2hbzkk-del.github.io/old-key-tax/pq-check/) · [`contracts/OldKeyTax.sol`](contracts/OldKeyTax.sol) |
| **Commercialization** | Users: holders of X Layer coins (they earn more by upgrading) and coin creators (a reason for holders to stay and upgrade). Model: 3% of every amount funded. It runs without a server: the contract holds the money, lists are public and signed. | [`fund()` cut](contracts/OldKeyTax.sol) · [control page](https://k58v2hbzkk-del.github.io/old-key-tax/run/) |
| **User and onchain activity** | Every reward pushes a holder to switch off their old key on X Layer, which is exactly the upgrade X Layer wants. The free checker shows any wallet what it loses on the old key. | [checker](https://k58v2hbzkk-del.github.io/old-key-tax/) · mainnet transactions below |
| **Completeness and UX** | Phone-first pages for every role: check a wallet, claim, fund and post (creator), count holders, judge tests. Tested end to end in a browser on a local chain and on mainnet. | [`test/`](test/) · pages above |

## How the daily list is fair

- Each holder counts with the **lowest** balance they held at 6 random check points in the day, so buying just before a check and selling after earns nothing.
- The check points come from the hash of the day's last block, so anyone can recompute them. The [count page](https://k58v2hbzkk-del.github.io/old-key-tax/count/) reads the coin's transfers straight from X Layer and anyone gets the same list.
- Splitting coins over many wallets earns the same total, and every old-key wallet in the split loses half.
- Pools and other contracts are left out; upgraded wallets (EIP-7702 accounts) are kept.
- Holders of the post-quantum badge (PQSBT) count 10% more.
- At most one seventh of the bonus pot can be paid in a day, and rewards unclaimed after 7 days go to the bonus pot.

## Limits (honest)

- The contract is not audited.
- The daily list is made off-chain. It is public, signed with the post-quantum key, and anyone can rebuild it, but someone has to post it each day.
- X Layer's free public RPC reads only 100 blocks per request, so counting an old coin's full history from a phone is slow; saved progress makes later counts read only new blocks.
- The pools so far are funded by the owner, not by a coin's creator. The real-coin pool pays real holders of `0xdA4d…5321`, who have not been told yet; all 8 were still on the old key at posting, so each can claim half.

## Live on X Layer mainnet

- Contract (current, post-quantum lists): `0x662efd1e34b744d7a28eea3d74fbdfdb758b7549`, deployed from the owner wallet `0xa4653ce8db3aae77f18d12bb9972db8b4c668d6e`. Daily lists count only with an SLH-DSA-SHA2-128s signature checked by X Layer's verifier precompile `0x786c…0101`.
- First version (lists posted by an ordinary wallet key): `0x8ddeb78546cd0be9fe334583c6558b864feeb838`, kept live as the first mainnet proof below
- Reads X Layer's EoaPolicy at `0x97cfa1f04861fec1d3093caae908261fbe4e61ae`
- Website and free wallet checker: https://k58v2hbzkk-del.github.io/old-key-tax/

## Try to cheat it

[`cheat/`](https://k58v2hbzkk-del.github.io/old-key-tax/cheat/) sends eight cheating attempts to the live contract as free test calls (fake quantum key, no signature, replayed signature, raised amount, key takeover by the owner's ordinary wallet, claiming someone else's reward, claiming more, claiming twice) and reads the real half-paid claim. First run on 30 Dec 2026 from a phone: **9 of 9 refused** on mainnet.

## Proof on X Layer mainnet: post-quantum version (test pool)

| Step | Transaction |
|---|---|
| Deploy `0x662e…7549` | `0xe412b0b45f59d87d7b58f327c22b96ed924686becf0bb9eabc4…` |
| Post day 1 list, approved by an SLH-DSA signature (key `0xccfa…d497`) that X Layer's verifier precompile checked | [0xb7e9…b395](https://web3.okx.com/explorer/x-layer/tx/0xb7e94edfd2eaa3a1a7605753f4d774bef2ab7c01985aa08cbb9e21f34dfbb395) |
| Claim: share 0.00009 OKB, paid 0.000045 OKB because the wallet is still on the old key (checked live against EoaPolicy) | [0x8190…0139](https://web3.okx.com/explorer/x-layer/tx/0x8190517c5a04853f939e0547dd23bba573ebe5835ff606ba1b913b09ca2b0139) |

List: [`lists/pq-test-pool-day1.json`](lists/pq-test-pool-day1.json).

## Proof on X Layer mainnet: first version (test pool)

A test pool funded by the owner, with the owner's own wallet as the only holder. That wallet is still on the old key, so the contract paid exactly half and moved the other half to the bonus pot.

| Step | Transaction |
|---|---|
| Post day 1 list (root `0x49e3…6123`) | [0x56ad…7178](https://web3.okx.com/explorer/x-layer/tx/0x56ad7f44724fd81072c3327f0292d62d6ab0612342d69b014014706cc4e27178) |
| Claim: share 0.00009 OKB, paid 0.000045 OKB (old key → half) | [0x4e35…7739](https://web3.okx.com/explorer/x-layer/tx/0x4e352d98c627bb172c9c699249178caf8cc1276b9b0094ecfda5aee641da7739) |

The day 1 list is published at [`lists/test-pool-day1.json`](lists/test-pool-day1.json); anyone can rebuild its root.

## Run the tests

```
npm install
npx hardhat test
```
