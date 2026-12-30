// Shared code for the Old Key Tax pages: chain, contract, wallet connection, daily list rules.
import { createPublicClient, createWalletClient, custom, http, fallback, parseAbi, keccak256, encodeAbiParameters, concat, getAddress, parseEther, formatEther } from './viem.js?v=4';
import { makeTree } from './tree.js?v=4';

export { getAddress, parseEther, formatEther };
export const TAX = '0x662efd1e34b744d7a28eea3d74fbdfdb758b7549';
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
]);
export const pub = createPublicClient({ chain, transport: fallback([http('https://rpc.xlayer.tech'), http('https://xlayerrpc.okx.com')]) });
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
