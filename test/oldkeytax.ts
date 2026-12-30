import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { network } from 'hardhat';
import { parseEther, getAddress, keccak256, toHex, hexToBytes, type Hex } from 'viem';
// @ts-ignore vendored OKX SDK, plain JS
import * as slh from '../vendor/xlayer-pqc/slh-dsa/index.js';
import { buildDay, type Entry } from '../lib/tree.ts';

const COIN = getAddress('0x00000000000000000000000000000000c0ffee00') as Hex;
const DAY = 86_400;
const VERIFIER = '0x786c617965720000000000000000000000000101';
const KEY = slh.keygenFromSeed(new Uint8Array(48).fill(9)); // test-only key

async function setup() {
  const { viem, networkHelpers } = (await network.create()) as any;
  const pub = await viem.getPublicClient();
  const [owner, operator, creator, up1, up2, old1, old2, stranger] = await viem.getWalletClients();
  const policy = await viem.deployContract('MockEoaPolicy');
  const tax = await viem.deployContract('OldKeyTax', [policy.address, owner.account.address]);
  const mockSlh = await viem.deployContract('MockSlhDsa');
  await networkHelpers.setCode(VERIFIER, await pub.getCode({ address: mockSlh.address }));
  const verifier = await viem.getContractAt('MockSlhDsa', VERIFIER);
  await tax.write.setPqKey([toHex(KEY.publicKey), '0x'], { account: owner.account });
  // Sign a digest with OKX's SDK, check it with the SDK, and let the stand-in verifier accept
  // exactly the precompile input the SDK builds.
  const pqSign = async (digest: Hex, key = KEY) => {
    const msg = hexToBytes(digest); const sig = slh.signDeterministic(key.secretKey, msg);
    if (!slh.verify(key.publicKey, msg, sig)) throw new Error('SDK rejected its own signature');
    await verifier.write.allow([keccak256(slh.encodeVerifyInput(key.publicKey, msg, sig))]);
    return toHex(sig);
  };
  const postDay = async (coin: Hex, day: number, root: Hex, shares: bigint, bonus: bigint, who = stranger) => {
    const sig = await pqSign(await tax.read.dayDigest([coin, day, root, shares, bonus]));
    return tax.write.postDay([coin, day, root, shares, bonus, sig], { account: who.account });
  };
  for (const w of [up1, up2]) await policy.write.set([w.account.address, true]);
  const as = (w: any) => ({ account: w.account });
  const bal = (w: any) => pub.getBalance({ address: w.account.address });
  // Claim and return the wallet's balance change after gas.
  const claim = async (w: any, day: number, e: Entry, proof: Hex[]) => {
    const before = await bal(w);
    const h = await tax.write.claim([COIN, day, e.share, e.bonus, proof], as(w));
    const r = await pub.getTransactionReceipt({ hash: h });
    return (await bal(w)) - before + r.gasUsed * r.effectiveGasPrice;
  };
  return { pqSign, postDay, verifier, viem, pub, networkHelpers, owner, operator, creator, up1, up2, old1, old2, stranger, policy, tax, as, bal, claim };
}

describe('Old Key Tax', () => {
  it('takes a 3% cut on funding and keeps the rest in the coin pool', async () => {
    const { tax, creator, as } = await setup();
    await tax.write.fund([COIN], { ...as(creator), value: parseEther('1') });
    const [open, bonus, funded] = await tax.read.pools([COIN]);
    assert.equal(open, parseEther('0.97')); assert.equal(bonus, 0n); assert.equal(funded, parseEther('0.97'));
    assert.equal(await tax.read.cutOwed(), parseEther('0.03'));
    await assert.rejects(tax.write.fund([COIN], { ...as(creator), value: 0n }));
  });

  it('upgraded wallets get the full share; old-key wallets get half and the rest goes to the bonus pot', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const list: Entry[] = [
      { account: s.up1.account.address, share: parseEther('0.4'), bonus: 0n },
      { account: s.old1.account.address, share: parseEther('0.4'), bonus: 0n },
    ];
    const d = buildDay(COIN, 1, list);
    await s.postDay(COIN, 1, d.root, d.shares, d.bonus);
    assert.equal(await s.claim(s.up1, 1, list[0], d.proof(0)), parseEther('0.4'));
    assert.equal(await s.claim(s.old1, 1, list[1], d.proof(1)), parseEther('0.2'));
    const [open, bonus] = await s.tax.read.pools([COIN]);
    assert.equal(open, parseEther('0.17')); assert.equal(bonus, parseEther('0.2'));
    assert.equal(await s.tax.read.isUpgraded([s.up1.account.address]), true);
    assert.equal(await s.tax.read.isUpgraded([s.old1.account.address]), false);
  });

  it('the bonus pot pays upgraded wallets only, at most 1/7 per day', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    // Day 1: an old-key wallet forfeits half of 0.7 → bonus pot holds 0.35.
    const l1: Entry[] = [{ account: s.old1.account.address, share: parseEther('0.7'), bonus: 0n }, { account: s.up1.account.address, share: parseEther('0.1'), bonus: 0n }];
    const d1 = buildDay(COIN, 1, l1);
    await s.postDay(COIN, 1, d1.root, d1.shares, 0n);
    await s.claim(s.old1, 1, l1[0], d1.proof(0));
    const pot = (await s.tax.read.pools([COIN]))[1];
    assert.equal(pot, parseEther('0.35'));
    // Day 2: asking for more than 1/7 of the pot is refused.
    const cap = pot / 7n;
    const tooBig = buildDay(COIN, 2, [{ account: s.up2.account.address, share: 0n, bonus: cap + 1n }]);
    await assert.rejects(s.postDay(COIN, 2, tooBig.root, 0n, cap + 1n));
    // A bonus listed for an old-key wallet is not paid to it; it goes back to the pot.
    const l2: Entry[] = [{ account: s.up2.account.address, share: 0n, bonus: cap / 2n }, { account: s.old2.account.address, share: 0n, bonus: cap / 2n }];
    const d2 = buildDay(COIN, 2, l2);
    await s.postDay(COIN, 2, d2.root, 0n, d2.bonus);
    assert.equal(await s.claim(s.up2, 2, l2[0], d2.proof(0)), cap / 2n);
    assert.equal(await s.claim(s.old2, 2, l2[1], d2.proof(1)), 0n);
    assert.equal((await s.tax.read.pools([COIN]))[1], pot - cap / 2n);
  });

  it('switching the old key back on before claiming means half again', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.up1.account.address, share: parseEther('0.5'), bonus: 0n }];
    const d = buildDay(COIN, 1, l);
    await s.postDay(COIN, 1, d.root, d.shares, 0n);
    await s.policy.write.set([s.up1.account.address, false]);
    assert.equal(await s.claim(s.up1, 1, l[0], d.proof(0)), parseEther('0.25'));
  });

  it('upgrading before claiming earns the full share', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.old1.account.address, share: parseEther('0.5'), bonus: 0n }];
    const d = buildDay(COIN, 1, l);
    await s.postDay(COIN, 1, d.root, d.shares, 0n);
    await s.policy.write.set([s.old1.account.address, true]);
    assert.equal(await s.claim(s.old1, 1, l[0], d.proof(0)), parseEther('0.5'));
  });

  it('refuses double claims, wrong amounts, other people\'s entries and unknown days', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.up1.account.address, share: parseEther('0.3'), bonus: 0n }, { account: s.up2.account.address, share: parseEther('0.3'), bonus: 0n }];
    const d = buildDay(COIN, 1, l);
    await s.postDay(COIN, 1, d.root, d.shares, 0n);
    await assert.rejects(s.tax.write.claim([COIN, 1, parseEther('0.9'), 0n, d.proof(0)], s.as(s.up1)));
    await assert.rejects(s.tax.write.claim([COIN, 1, l[0].share, 0n, d.proof(0)], s.as(s.stranger)));
    await assert.rejects(s.tax.write.claim([COIN, 9, l[0].share, 0n, d.proof(0)], s.as(s.up1)));
    await s.claim(s.up1, 1, l[0], d.proof(0));
    await assert.rejects(s.tax.write.claim([COIN, 1, l[0].share, 0n, d.proof(0)], s.as(s.up1)));
  });

  it('days must go forward, and lists cannot exceed the pool', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.up1.account.address, share: parseEther('0.5'), bonus: 0n }];
    const d = buildDay(COIN, 5, l);
    await assert.rejects(s.postDay(COIN, 5, d.root, parseEther('2'), 0n));
    await s.postDay(COIN, 5, d.root, d.shares, 0n);
    await assert.rejects(s.postDay(COIN, 5, d.root, 0n, 0n));
    await assert.rejects(s.postDay(COIN, 4, d.root, 0n, 0n));
  });

  it('a list counts only with a valid post-quantum signature, whoever sends it', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.up1.account.address, share: parseEther('0.5'), bonus: 0n }];
    const d = buildDay(COIN, 1, l);
    const digest = await s.tax.read.dayDigest([COIN, 1, d.root, d.shares, 0n]);
    // No signature, a short signature, or the owner's ECDSA key alone: refused.
    await assert.rejects(s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, '0x'], s.as(s.owner)));
    await assert.rejects(s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, '0x1234'], s.as(s.owner)));
    // A real signature from a different post-quantum key: refused.
    const other = slh.keygenFromSeed(new Uint8Array(48).fill(3));
    const wrongKeySig = await s.pqSign(digest, other);
    await assert.rejects(s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, wrongKeySig], s.as(s.stranger)));
    // The right key's signature, but for a bigger amount than what is sent: refused.
    const forMore = await s.pqSign(await s.tax.read.dayDigest([COIN, 1, d.root, parseEther('0.9'), 0n]));
    await assert.rejects(s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, forMore], s.as(s.stranger)));
    // A tampered signature: refused.
    const good = await s.pqSign(digest);
    const bad = (good.slice(0, -2) + (good.endsWith('00') ? '01' : '00')) as Hex;
    await assert.rejects(s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, bad], s.as(s.stranger)));
    // The right signature: accepted, from anyone.
    await s.tax.write.postDay([COIN, 1, d.root, d.shares, 0n, good], s.as(s.stranger));
    assert.equal((await s.tax.read.days_([COIN, 1]))[0], d.root);
    // The same signature cannot be replayed for another day.
    await assert.rejects(s.tax.write.postDay([COIN, 2, d.root, 0n, 0n, good], s.as(s.stranger)));
  });

  it('the owner sets the first post-quantum key; after that only that key can hand over', async () => {
    const s = await setup();
    const next = slh.keygenFromSeed(new Uint8Array(48).fill(5));
    const nextKey = toHex(next.publicKey);
    // The owner's ECDSA key can no longer change it.
    await assert.rejects(s.tax.write.setPqKey([nextKey, '0x'], s.as(s.owner)));
    // A signature from the new key itself does not count; the current key must approve.
    const selfSig = await s.pqSign(await s.tax.read.rotateDigest([nextKey]), next);
    await assert.rejects(s.tax.write.setPqKey([nextKey, selfSig], s.as(s.owner)));
    const ok = await s.pqSign(await s.tax.read.rotateDigest([nextKey]));
    await s.tax.write.setPqKey([nextKey, ok], s.as(s.stranger));
    assert.equal(await s.tax.read.pqKey(), nextKey);
    // The old approval cannot be replayed.
    await assert.rejects(s.tax.write.setPqKey([nextKey, ok], s.as(s.stranger)));
    // Lists signed by the old key now fail; the new key works.
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const d = buildDay(COIN, 1, [{ account: s.up1.account.address, share: 1n, bonus: 0n }]);
    await assert.rejects(s.postDay(COIN, 1, d.root, 1n, 0n));
    const sig = await s.pqSign(await s.tax.read.dayDigest([COIN, 1, d.root, 1n, 0n]), next);
    await s.tax.write.postDay([COIN, 1, d.root, 1n, 0n, sig], s.as(s.stranger));
  });

  it('after 7 days unclaimed rewards move to the bonus pot, and late claims are refused', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    const l: Entry[] = [{ account: s.up1.account.address, share: parseEther('0.6'), bonus: 0n }];
    const d = buildDay(COIN, 1, l);
    await s.postDay(COIN, 1, d.root, d.shares, 0n);
    await assert.rejects(s.tax.write.sweep([COIN, 1], s.as(s.stranger)));
    await s.networkHelpers.time.increase(7 * DAY + 1);
    await assert.rejects(s.tax.write.claim([COIN, 1, l[0].share, 0n, d.proof(0)], s.as(s.up1)));
    await s.tax.write.sweep([COIN, 1], s.as(s.stranger));
    assert.equal((await s.tax.read.pools([COIN]))[1], parseEther('0.6'));
    await s.tax.write.sweep([COIN, 1], s.as(s.stranger));
    assert.equal((await s.tax.read.pools([COIN]))[1], parseEther('0.6'));
  });

  it('the money always adds up: balance = open + bonus + owed to lists + cut', async () => {
    const s = await setup();
    const ws = [s.up1, s.up2, s.old1, s.old2];
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('6') });
    for (let day = 1; day <= 10; day++) {
      const pot = (await s.tax.read.pools([COIN]))[1];
      const l: Entry[] = ws.map((w, i) => ({ account: w.account.address, share: parseEther('0.05') * BigInt(i + 1), bonus: (pot / 7n) / 4n }));
      const d = buildDay(COIN, day, l);
      await s.postDay(COIN, day, d.root, d.shares, d.bonus);
      for (let i = 0; i < 4; i++) if ((day + i) % 3) await s.claim(ws[i], day, l[i], d.proof(i));
      if (day % 2 === 0) await s.policy.write.set([s.old1.account.address, day % 4 === 0]);
      await s.networkHelpers.time.increase(DAY);
      if (day > 7) await s.tax.write.sweep([COIN, day - 7], s.as(s.stranger));
      let owed = 0n; for (let k = 1; k <= day; k++) owed += (await s.tax.read.days_([COIN, k]))[2];
      const [open, bonus] = await s.tax.read.pools([COIN]);
      assert.equal(await s.pub.getBalance({ address: s.tax.address }), open + bonus + owed + (await s.tax.read.cutOwed()));
    }
  });

  it('only the owner can take the cut or change the owner', async () => {
    const s = await setup();
    await s.tax.write.fund([COIN], { ...s.as(s.creator), value: parseEther('1') });
    await assert.rejects(s.tax.write.withdrawCut([s.stranger.account.address], s.as(s.stranger)));
    await assert.rejects(s.tax.write.setOwner([s.stranger.account.address], s.as(s.stranger)));
    const before = await s.bal(s.stranger);
    await s.tax.write.withdrawCut([s.stranger.account.address], s.as(s.owner));
    assert.equal((await s.bal(s.stranger)) - before, parseEther('0.03'));
    assert.equal(await s.tax.read.cutOwed(), 0n);
  });
});
