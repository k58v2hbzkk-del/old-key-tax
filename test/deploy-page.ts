import assert from 'node:assert/strict';
import { it } from 'node:test';
import { readFileSync } from 'node:fs';
import { network } from 'hardhat';
import { getAddress } from 'viem';

// Sends the exact transaction the deploy page sends, and checks the result.
it('the deploy page creates a contract with the right owner and upgrade record, and no post-quantum key yet', async () => {
  const { viem } = (await network.create()) as any;
  const pub = await viem.getPublicClient(); const [w] = await viem.getWalletClients();
  const page = readFileSync(new URL('../deploy/index.html', import.meta.url), 'utf8');
  const js = page.split('<script>')[1].split('</script>')[0];
  const pick = (name: string) => js.match(new RegExp(`const ${name} = '(0x[0-9a-fA-F]+)'`))![1];
  const pad = (a: string) => a.toLowerCase().replace('0x', '').padStart(64, '0');
  const POLICY = pick('POLICY'), OWNER = pick('OWNER');
  const hash = await w.sendTransaction({ data: (pick('BYTECODE') + pad(POLICY) + pad(OWNER)) as `0x${string}` });
  const r = await pub.waitForTransactionReceipt({ hash });
  const c = await viem.getContractAt('OldKeyTax', r.contractAddress);
  assert.equal(await c.read.owner(), getAddress(OWNER));
  assert.equal(await c.read.pqKey(), '0x' + '0'.repeat(64));
  assert.equal(await c.read.policy(), getAddress(POLICY));
  assert.equal(OWNER, '0xa4653ce8db3aae77f18d12bb9972db8b4c668d6e');
  console.log('deploy gas', r.gasUsed);
});
