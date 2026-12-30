// Builds a day's public reward list as a Merkle tree that matches OldKeyTax.claim.
// Anyone can rebuild it from the published JSON and check the root on-chain.
import { encodeAbiParameters, keccak256, concat, type Hex } from 'viem';

export type Entry = { account: Hex; share: bigint; bonus: bigint };

export const leafOf = (coin: Hex, day: number, e: Entry): Hex =>
  keccak256(keccak256(encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint32' }, { type: 'address' }, { type: 'uint256' }, { type: 'uint256' }],
    [coin, day, e.account, e.share, e.bonus])));

const pair = (a: Hex, b: Hex): Hex => (BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a])));

export function buildDay(coin: Hex, day: number, entries: Entry[]) {
  const leaves = entries.map((e) => leafOf(coin, day, e));
  const layers: Hex[][] = [leaves];
  while (layers[layers.length - 1].length > 1) {
    const cur = layers[layers.length - 1]; const next: Hex[] = [];
    for (let i = 0; i < cur.length; i += 2) next.push(i + 1 < cur.length ? pair(cur[i], cur[i + 1]) : cur[i]);
    layers.push(next);
  }
  const root = layers[layers.length - 1][0];
  const proof = (i: number): Hex[] => {
    const out: Hex[] = [];
    for (let l = 0; l < layers.length - 1; l++) { const sib = i ^ 1; if (sib < layers[l].length) out.push(layers[l][sib]); i >>= 1; }
    return out;
  };
  const shares = entries.reduce((s, e) => s + e.share, 0n);
  const bonus = entries.reduce((s, e) => s + e.bonus, 0n);
  return { root, proof, shares, bonus };
}
