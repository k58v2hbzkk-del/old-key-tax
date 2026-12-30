// Writes deploy/index.html with the compiled OldKeyTax bytecode built in.
// Run after `npx hardhat build`: node scripts/make-deploy-page.mjs
import { readFileSync, writeFileSync } from 'node:fs';
const art = JSON.parse(readFileSync(new URL('../artifacts/contracts/OldKeyTax.sol/OldKeyTax.json', import.meta.url)));
const tpl = readFileSync(new URL('./deploy-template.html', import.meta.url), 'utf8');
writeFileSync(new URL('../deploy/index.html', import.meta.url), tpl.replace('__BYTECODE__', art.bytecode));
console.log('deploy/index.html written,', (art.bytecode.length - 2) / 2, 'bytes of bytecode');
