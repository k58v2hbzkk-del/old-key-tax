import { keccak256, encodeAbiParameters, concat, type Hex } from 'viem';
// @ts-ignore plain JS shared with the website
import { makeTree } from '../app/tree.js';
export type Entry = { account: Hex; share: bigint; bonus: bigint };
const t = makeTree({ keccak256, encodeAbiParameters, concat });
export const leafOf: (coin: Hex, day: number, e: Entry) => Hex = t.leafOf;
export const buildDay: (coin: Hex, day: number, e: Entry[]) => { root: Hex; proof: (i: number) => Hex[]; shares: bigint; bonus: bigint } = t.buildDay;
