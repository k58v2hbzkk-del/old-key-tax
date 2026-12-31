// Shared code for the Old Key Tax pages: chain, contract, wallet connection, daily list rules.
import { createPublicClient, createWalletClient, custom, http, fallback, parseAbi, keccak256, encodeAbiParameters, concat, getAddress, parseEther, formatEther, decodeFunctionData, decodeEventLog, ContractFunctionRevertedError, BaseError } from './viem.js?v=5';
import { makeTree } from './tree.js?v=4';

export { getAddress, parseEther, formatEther, decodeFunctionData, decodeEventLog, keccak256 };
export const TAX = '0x662efd1e34b744d7a28eea3d74fbdfdb758b7549';
// X Layer's post-quantum badge (PQSBT), found in the PQ Future launchpad's code, which gates on it.
export const PQSBT = '0xb6cfcef7bfa347e9976d2a22eec6b8e48002db04';
const BAL = [{ name: 'balanceOf', type: 'function', stateMutability: 'view', inputs: [{ type: 'address' }], outputs: [{ type: 'uint256' }] }];
export const hasBadge = (a) => pub.readContract({ address: PQSBT, abi: BAL, functionName: 'balanceOf', args: [a] }).then((n) => n > 0n).catch(() => false);
export const EXPLORER = 'https://web3.okx.com/explorer/x-layer';
export const chain = { id: 196, name: 'X Layer', nativeCurrency: { name: 'OKB', symbol: 'OKB', decimals: 18 }, rpcUrls: { default: { http: ['https://rpc.xlayer.tech'] } } };
export const abi = parseAbi([
  'function fund(address coin) payable',
  'function postDay(address coin, uint32 day, bytes32 root, uint256 shares, uint256 bonus, bytes sig)',
  'function setPqKey(bytes32 newKey, bytes sig)',
  'function pqKey() view returns (bytes32)',
  'function dayDigest(address coin, uint32 day, bytes32 root, uint256 shares, uint256 bonus) view returns (bytes32)',
  'function claim(address coin, uint32 day, uint256 share, uint256 bonus, bytes32[] proof)',
  'function sweep(address coin, uint32 day)',
  'function isUpgraded(address) view returns (bool)',
  'function pools(address) view returns (uint256 open, uint256 bonus, uint256 funded, uint32 lastDay)',
  'function days_(address, uint32) view returns (bytes32 root, uint64 deadline, uint256 left)',
  'function claimed(address, uint32, address) view returns (bool)',
  'function owner() view returns (address)',
  'event Claimed(address indexed coin, uint32 indexed day, address indexed account, bool upgraded, uint256 paid, uint256 forfeited)',
  'error NotOwner()', 'error NothingSent()', 'error DayNotNew()', 'error TooMuch()', 'error NoSuchDay()', 'error AlreadyClaimed()',
  'error BadProof()', 'error ClaimWindowClosed()', 'error ClaimWindowOpen()', 'error PayFailed()', 'error NoPqKey()', 'error BadSignature()',
]);
export const pub = createPublicClient({ chain, pollingInterval: 1500, transport: fallback([http('https://rpc.xlayer.tech'), http('https://xlayerrpc.okx.com')]) });
export const read = (functionName, args = [], address = TAX) => pub.readContract({ address, abi, functionName, args });
export const tree = makeTree({ keccak256, encodeAbiParameters, concat });

export function addr(v) {
  v = String(v || '').trim(); if (/^xko/i.test(v)) v = '0x' + v.slice(3);
  return /^0x[0-9a-fA-F]{40}$/.test(v) ? getAddress(v) : null;
}
export const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
export const okb = (wei) => Number(formatEther(BigInt(wei))).toLocaleString(undefined, { maximumFractionDigits: 8 }) + ' OKB';

export async function connect() {
  const eth = window.okxwallet || window.ethereum;
  if (!eth) throw new Error('No wallet here. Open this page in the OKX Wallet app: Discover → paste the link.');
  const [account] = await eth.request({ method: 'eth_requestAccounts' });
  if (parseInt(await eth.request({ method: 'eth_chainId' }), 16) !== 196) await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0xc4' }] });
  const wallet = createWalletClient({ chain, transport: custom(eth), account: getAddress(account) });
  return { account: getAddress(account), wallet };
}

// Send a contract call from the connected wallet and wait for X Layer to confirm it.
export async function send(wallet, functionName, args, value, address = TAX) {
  const hash = await wallet.writeContract({ address, abi, functionName, args, value });
  const r = await pub.waitForTransactionReceipt({ hash, timeout: 180_000 });
  if (r.status !== 'success') throw new Error('Transaction failed: ' + EXPLORER + '/tx/' + hash);
  return hash;
}
export const txLink = (h) => `<a href="${EXPLORER}/tx/${h}" target="_blank">${short(h)}</a>`;
export const errText = (e) => (e && (e.shortMessage || e.message)) || String(e);

// Run a call against the live contract without sending anything, and return the contract's refusal reason.
export async function attempt(functionName, args, account) {
  try { await pub.simulateContract({ address: TAX, abi, functionName, args, account }); return { ok: true }; }
  catch (e) {
    const r = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    return { ok: false, reason: (r && r.data && r.data.errorName) || (e.shortMessage || e.message || String(e)).slice(0, 120) };
  }
}
