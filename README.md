# Old Key Tax

A coin's trading fees are shared with its holders every day. Wallets that have switched off their old key on X Layer get their full share. Wallets still on the old key get half, and the other half goes to the upgraded ones.

Built for the X Layer × Pump.fun Post-Quantum Ecosystem Hackathon. Work in progress.

- [Live check](check/): reads X Layer mainnet's record of upgraded wallets from your browser.


## Live on X Layer mainnet

- Contract: `0x8ddeb78546cd0be9fe334583c6558b864feeb838` (deployed from the owner wallet `0xa4653ce8db3aae77f18d12bb9972db8b4c668d6e`)
- Reads X Layer's EoaPolicy at `0x97cfa1f04861fec1d3093caae908261fbe4e61ae`
- Website and free wallet checker: https://k58v2hbzkk-del.github.io/old-key-tax/

## Run the tests

```
npm install
npx hardhat test
```
