import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { keccak256 } from 'viem';
// @ts-ignore plain JS shared with the website
import { lowestBalances, shareOut, checkpoints, parseTransfer, isPlainContract, TRANSFER_TOPIC } from '../app/holders.js';

const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40), POOL = '0x' + 'd'.repeat(40), Z = '0x' + '0'.repeat(40);
const tr = (block: number, from: string, to: string, value: bigint, index = 0) => ({ block, index, from, to, value });

describe('daily holder list', () => {
  it('counts each holder at their lowest balance across the checks', () => {
    const start = new Map([[A, 100n], [B, 100n]]);
    // A holds all day. B sells 90 at block 15 and buys back at 25: lowest is 10.
    // C buys 500 at block 19 and sells at 21, between checks 10/20/30: never counted at block 10.
    const day = [tr(15, B, POOL, 90n), tr(25, POOL, B, 90n), tr(19, POOL, C, 500n), tr(21, C, POOL, 500n)];
    const { mins } = lowestBalances(start, day, [10, 20, 30]);
    assert.equal(mins.get(A), 100n); assert.equal(mins.get(B), 10n); assert.equal(mins.get(C), 0n);
  });

  it('a holder who buys right before a check and sells right after earns nothing', () => {
    const { mins } = lowestBalances(new Map([[A, 100n]]), [tr(9, POOL, C, 1000n), tr(11, C, POOL, 1000n)], [10, 20]);
    assert.equal(mins.get(C), 0n);
  });

  it('splitting coins over many wallets earns the same total', () => {
    const one = shareOut(new Map([[A, 100n], [B, 100n]]), 1000n);
    const split = new Map<string, bigint>([[B, 100n]]); for (let i = 1; i <= 10; i++) split.set('0x' + i.toString(16).padStart(40, '0'), 10n);
    const many = shareOut(split, 1000n);
    const total = many.filter((r: any) => r.account !== B).reduce((s: bigint, r: any) => s + r.share, 0n);
    assert.equal(one.find((r: any) => r.account === A).share, 500n); assert.equal(total, 500n);
  });

  it('pools and burn addresses get nothing, and shares never exceed the amount', () => {
    const rows = shareOut(new Map([[A, 3n], [B, 7n], [POOL, 1000n], [Z, 5n]]), 1001n, new Set([POOL]));
    assert.deepEqual(rows.map((r: any) => r.account), [B, A]);
    assert.ok(rows.reduce((s: bigint, r: any) => s + r.share, 0n) <= 1001n);
  });

  it('holders of the post-quantum badge get a 10% bigger weight', () => {
    const rows = shareOut(new Map([[A, 100n], [B, 100n]]), 2100n, new Set(), new Set([A]));
    const a = rows.find((r: any) => r.account === A), b = rows.find((r: any) => r.account === B);
    assert.equal(a.weight, 110n); assert.equal(a.badge, true); assert.equal(b.badge, false);
    assert.equal(a.share, 1100n); assert.equal(b.share, 1000n);
  });

  it('mints and burns move supply correctly', () => {
    const { after } = lowestBalances(new Map(), [tr(1, Z, A, 50n), tr(2, A, Z, 20n)], [3]);
    assert.equal(after.get(A), 30n); assert.equal(after.has(Z), false);
  });

  it('check points are inside the day and anyone gets the same ones from the same block hash', () => {
    const seed = keccak256('0x1234');
    const p1 = checkpoints(keccak256, seed, 1000, 87399, 6), p2 = checkpoints(keccak256, seed, 1000, 87399, 6);
    assert.deepEqual(p1, p2); assert.equal(p1.length, 6);
    assert.ok(p1.every((b: number) => b >= 1000 && b <= 87399));
    assert.notDeepEqual(checkpoints(keccak256, keccak256('0x99'), 1000, 87399, 6), p1);
  });

  it('reads a real Transfer log and tells upgraded wallets apart from pools', () => {
    const t = parseTransfer({ blockNumber: '0x10', logIndex: '0x2', topics: [TRANSFER_TOPIC, '0x' + '0'.repeat(24) + 'a'.repeat(40), '0x' + '0'.repeat(24) + 'b'.repeat(40)], data: '0x' + (12345n).toString(16).padStart(64, '0') });
    assert.deepEqual(t, { block: 16, index: 2, from: A, to: B, value: 12345n });
    assert.equal(isPlainContract('0x'), false);
    assert.equal(isPlainContract('0xef0100' + 'ab'.repeat(20)), false); // upgraded wallet, still a person
    assert.equal(isPlainContract('0x6080604052'), true); // a contract such as a pool
  });
});

describe('saved progress', () => {
  it('counting again from saved progress gives the same lowest balances as reading everything', async () => {
    // @ts-ignore
    const h = await import('../app/holders.js');
    const A = '0x' + 'a'.repeat(40), B = '0x' + 'b'.repeat(40), C = '0x' + 'c'.repeat(40), Z = '0x' + '0'.repeat(40);
    const t = (block: number, from: string, to: string, value: bigint) => ({ block, index: 0, from, to, value });
    const hist = [t(1, Z, A, 1000n), t(50, A, B, 300n), t(120, B, C, 100n), t(160, A, C, 50n), t(210, C, A, 20n)];
    const DAY = 100, end1 = 150, end2 = 220;
    // First count up to block 150, then save.
    const s1 = new Map(); hist.filter((x) => x.block <= end1 - DAY).forEach((x) => h.apply(s1, x));
    const r1 = h.lowestBalances(s1, hist.filter((x) => x.block > end1 - DAY && x.block <= end1), [60, 140]);
    const saved = h.fromCache(h.toCache(end1, r1.after, hist.filter((x) => x.block > end1 - DAY && x.block <= end1)));
    // Second count up to block 220 from the save.
    const fresh = hist.filter((x) => x.block > end1 && x.block <= end2); const ds = end2 - DAY + 1;
    const start = h.balancesAt(saved.balances, saved.recent.filter((x: any) => x.block >= ds));
    const viaCache = h.lowestBalances(start, saved.recent.concat(fresh).filter((x: any) => x.block >= ds), [130, 200]).mins;
    // Same count from the full history.
    const full = new Map(); hist.filter((x) => x.block < ds).forEach((x) => h.apply(full, x));
    const direct = h.lowestBalances(full, hist.filter((x) => x.block >= ds && x.block <= end2), [130, 200]).mins;
    for (const a of [A, B, C]) assert.equal(viaCache.get(a) || 0n, direct.get(a) || 0n);
  });
});
