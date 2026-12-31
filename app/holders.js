// Turns a coin's Transfer history into a fair daily share list.
// Pure functions, shared by the website and the tests.
//
// Rules:
// - The day's check points are random blocks inside the day, derived from the hash of the day's
//   last block, so anyone can recompute them.
// - Each holder counts with the LOWEST balance they had across the check points, so buying just
//   before a check and selling after it earns nothing.
// - Shares are split in proportion to those lowest balances. Splitting coins over many wallets
//   gives the same total.

export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
const ZERO = '0x0000000000000000000000000000000000000000';
const DEAD = '0x000000000000000000000000000000000000dead';

export function parseTransfer(log) {
  return {
    block: Number(BigInt(log.blockNumber)),
    index: Number(BigInt(log.logIndex)),
    from: '0x' + log.topics[1].slice(26).toLowerCase(),
    to: '0x' + log.topics[2].slice(26).toLowerCase(),
    value: BigInt(log.data === '0x' ? 0 : log.data),
  };
}

// Check-point blocks: `count` blocks in [start, end], from `seed` (the end block's hash).
export function checkpoints(keccak256, seedHex, start, end, count) {
  const span = BigInt(end - start + 1); const out = new Set();
  for (let i = 0; out.size < count && i < count * 20; i++) {
    const h = BigInt(keccak256(seedHex + i.toString(16).padStart(64, '0').slice(-64)));
    out.add(start + Number(h % span));
  }
  return [...out].sort((a, b) => a - b);
}

// balances: Map(address -> bigint) as of the block before the day's first transfer.
// transfers: the day's transfers (any order). Returns Map(address -> lowest balance at the check points).
export function lowestBalances(balances, transfers, points) {
  const bal = new Map(balances);
  const sorted = transfers.slice().sort((a, b) => a.block - b.block || a.index - b.index);
  const mins = new Map(); let t = 0;
  points.forEach((cp, i) => {
    while (t < sorted.length && sorted[t].block <= cp) { apply(bal, sorted[t]); t++; }
    for (const [a, b] of bal) {
      if (i === 0) mins.set(a, b);
      else mins.set(a, mins.has(a) ? (b < mins.get(a) ? b : mins.get(a)) : 0n);
    }
  });
  for (; t < sorted.length; t++) apply(bal, sorted[t]);
  return { mins, after: bal };
}

export function apply(bal, tr) {
  if (tr.from !== ZERO) bal.set(tr.from, (bal.get(tr.from) || 0n) - tr.value);
  if (tr.to !== ZERO) bal.set(tr.to, (bal.get(tr.to) || 0n) + tr.value);
}

// Split `amount` in proportion to each holder's lowest balance. `skip` holds addresses that
// cannot hold for themselves (pools, contracts). Remainders from rounding stay in the pool.
// `boosted` holds addresses that hold X Layer's post-quantum badge (PQSBT): their weight counts
// BADGE_BONUS_PCT percent more.
export const BADGE_BONUS_PCT = 10n;
export function shareOut(mins, amount, skip = new Set(), boosted = new Set()) {
  const rows = [...mins].filter(([a, b]) => b > 0n && a !== ZERO && a !== DEAD && !skip.has(a))
    .map(([a, b]) => [a, boosted.has(a) ? b + (b * BADGE_BONUS_PCT) / 100n : b, boosted.has(a)]);
  const total = rows.reduce((s, [, b]) => s + b, 0n);
  if (total === 0n) return [];
  return rows.map(([account, b, badge]) => ({ account, weight: b, badge, share: (amount * b) / total }))
    .filter((r) => r.share > 0n)
    .sort((x, y) => (y.share > x.share ? 1 : y.share < x.share ? -1 : 0));
}

// Code at an address: empty for a normal wallet; 0xef0100… for a wallet delegated with EIP-7702
// (how X Layer's upgraded wallets look). Anything else is a contract such as a pool.
export const isPlainContract = (code) => !!code && code !== '0x' && !code.toLowerCase().startsWith('0xef0100');

export function unapply(bal, tr) {
  if (tr.from !== ZERO) bal.set(tr.from, (bal.get(tr.from) || 0n) + tr.value);
  if (tr.to !== ZERO) bal.set(tr.to, (bal.get(tr.to) || 0n) - tr.value);
}

// Saved progress for a coin: balances as of `block`, plus transfers of the last day before it,
// so the next count only has to read the new blocks.
export function toCache(block, balances, recent) {
  return JSON.stringify({ v: 1, block, balances: [...balances].filter(([, b]) => b !== 0n).map(([a, b]) => [a, b.toString()]),
    recent: recent.map((t) => [t.block, t.index, t.from, t.to, t.value.toString()]) });
}
export function fromCache(text) {
  const c = JSON.parse(text); if (c.v !== 1) return null;
  return { block: c.block, balances: new Map(c.balances.map(([a, b]) => [a, BigInt(b)])),
    recent: c.recent.map(([block, index, from, to, v]) => ({ block, index, from, to, value: BigInt(v) })) };
}

// Balances at the start of the day, from balances at `block` and every transfer after dayStart up to `block`.
export function balancesAt(balancesAtBlock, transfersSinceDayStart) {
  const bal = new Map(balancesAtBlock);
  transfersSinceDayStart.slice().sort((a, b) => b.block - a.block || b.index - a.index).forEach((t) => unapply(bal, t));
  return bal;
}
