# Old Key Tax

A coin's trading fees are shared with its holders every day. Wallets that have switched off their old key on X Layer get their full share. Wallets still on the old key get half, and the other half goes to the upgraded ones.

Built for the X Layer × Pump.fun Post-Quantum Ecosystem Hackathon. Work in progress.

- [Live check](check/): reads X Layer mainnet's record of upgraded wallets from your browser.


## Live on X Layer mainnet

- Contract (current, post-quantum lists): `0x662efd1e34b744d7a28eea3d74fbdfdb758b7549`, deployed from the owner wallet `0xa4653ce8db3aae77f18d12bb9972db8b4c668d6e`. Daily lists count only with an SLH-DSA-SHA2-128s signature checked by X Layer's verifier precompile `0x786c…0101`.
- First version (lists posted by an ordinary wallet key): `0x8ddeb78546cd0be9fe334583c6558b864feeb838`, kept live as the first mainnet proof below
- Reads X Layer's EoaPolicy at `0x97cfa1f04861fec1d3093caae908261fbe4e61ae`
- Website and free wallet checker: https://k58v2hbzkk-del.github.io/old-key-tax/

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
