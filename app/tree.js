// One source for the daily reward list, used by the website and by the tests.
// Pass in viem's helpers so this file runs both in the browser and in Node.
export function makeTree({ keccak256, encodeAbiParameters, concat }) {
  const leafOf = (coin, day, e) => keccak256(keccak256(encodeAbiParameters(
    [{ type: 'address' }, { type: 'uint32' }, { type: 'address' }, { type: 'uint256' }, { type: 'uint256' }],
    [coin, day, e.account, BigInt(e.share), BigInt(e.bonus)])));
  const pair = (a, b) => (BigInt(a) < BigInt(b) ? keccak256(concat([a, b])) : keccak256(concat([b, a])));
  function buildDay(coin, day, entries) {
    const layers = [entries.map((e) => leafOf(coin, day, e))];
    while (layers[layers.length - 1].length > 1) {
      const cur = layers[layers.length - 1]; const next = [];
      for (let i = 0; i < cur.length; i += 2) next.push(i + 1 < cur.length ? pair(cur[i], cur[i + 1]) : cur[i]);
      layers.push(next);
    }
    const proof = (i) => { const out = []; for (let l = 0; l < layers.length - 1; l++) { if ((i ^ 1) < layers[l].length) out.push(layers[l][i ^ 1]); i >>= 1; } return out; };
    return {
      root: layers[layers.length - 1][0], proof,
      shares: entries.reduce((s, e) => s + BigInt(e.share), 0n),
      bonus: entries.reduce((s, e) => s + BigInt(e.bonus), 0n),
    };
  }
  return { leafOf, buildDay };
}
