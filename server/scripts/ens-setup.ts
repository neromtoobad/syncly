// node scripts/ens-setup.ts            → registers hiresyncly.eth on ENSv2 and gives every agent a subname
// node scripts/ens-setup.ts --dry      → prints what it would send, sends nothing
//
// Run once, from the machine that holds the ENS operator key (~/.syncly-ens-operator, or
// ENS_OPERATOR_KEY). It is idempotent: every step checks the chain first, and progress is saved in
// deployments/ens-<chain>.json, so a re-run picks up where the last one stopped.
//
// Registry steps (resolver deploy, commit/reveal, subregistry, subnames) use calldata from ENS's own
// CLI (github.com/ensdomains/ens-cli; set ENS_CLI to its ens.mjs). Record writes and role grants are
// encoded here, because the ENSv2 PermissionedResolver takes DNS-encoded names.
//
// Agents' addresses come from the live CFO snapshot (public): the agents' keys never leave Railway.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createPublicClient, createWalletClient, encodeFunctionData, erc20Abi, getAddress, http, parseAbi, type Address, type Hex } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { mainnet, sepolia } from 'viem/chains';
import { DEPLOYMENT_FILE, ENS_CHAIN, ENS_RPC, ENS_V2, PARENT, ROLE, type EnsDeployment } from '../src/ens/config.ts';
import { RESOLVER_ABI, agentName, staticRecords, recordCalls, CFO_KEYS } from '../src/ens/records.ts';
import { dnsEncode } from '../src/ens/encode.ts';

const DRY = process.argv.includes('--dry');
const CLI = process.env.ENS_CLI ?? 'ens';
const LIVE_API = process.env.SYNCLY_API ?? 'https://hiresyncly.site';

const keyFile = join(homedir(), '.syncly-ens-operator');
const pk = (process.env.ENS_OPERATOR_KEY ?? (existsSync(keyFile) ? readFileSync(keyFile, 'utf8') : '')).trim() as Hex;
if (!pk) throw new Error(`no operator key: set ENS_OPERATOR_KEY or write ${keyFile}`);
const operator = privateKeyToAccount(pk);
const chain = ENS_CHAIN === 'sepolia' ? sepolia : mainnet;
const pub = createPublicClient({ chain, transport: http(ENS_RPC) });
const wallet = createWalletClient({ account: operator, chain, transport: http(ENS_RPC) });

const prior: Partial<EnsDeployment> = existsSync(DEPLOYMENT_FILE) ? JSON.parse(readFileSync(DEPLOYMENT_FILE, 'utf8')) : {};
const dep: Partial<EnsDeployment> = { chain: ENS_CHAIN, parent: PARENT, operator: operator.address, txs: {}, agents: {}, ...prior };
const save = () => { dep.at = new Date().toISOString(); if (!DRY) writeFileSync(DEPLOYMENT_FILE, JSON.stringify(dep, null, 2) + '\n'); };

function cli(args: string[]): any {
  const cmd = CLI.endsWith('.mjs') ? 'node' : CLI;
  const full = [...(CLI.endsWith('.mjs') ? [CLI] : []), ...args, '--chain', ENS_CHAIN, '--rpc', ENS_RPC, '--format', 'json'];
  const out = execFileSync(cmd, full, { encoding: 'utf8' });
  return JSON.parse(out);
}

async function send(label: string, tx: { to: Address; data: Hex; value?: string | bigint }) {
  if (dep.txs![label]) { console.log(`✓ ${label} (already sent ${dep.txs![label]})`); return; }
  const value = tx.value ? BigInt(tx.value) : 0n;
  await pub.call({ account: operator.address, to: tx.to, data: tx.data, value }); // reverts here, not on-chain
  if (DRY) { console.log(`• would send ${label} → ${tx.to}`); return; }
  const hash = await wallet.sendTransaction({ to: tx.to, data: tx.data, value });
  const r = await pub.waitForTransactionReceipt({ hash });
  if (r.status !== 'success') throw new Error(`${label} reverted: ${hash}`);
  dep.txs![label] = hash;
  save();
  console.log(`✓ ${label} ${ENS_V2.explorer}/tx/${hash}`);
}

const bal = await pub.getBalance({ address: operator.address });
console.log(`operator ${operator.address} on ${ENS_CHAIN}: ${Number(bal) / 1e18} ETH`);
if (bal === 0n && !DRY) throw new Error('operator has no ETH for gas');

// 0. who the agents are, from the live company
const snap = await (await fetch(`${LIVE_API}/api/cfo`)).json();
const roster: { role: string; address: Address }[] = snap.snapshot.agents.map((a: any) => ({ role: a.role, address: getAddress(a.address) }));
const cfoAddr = getAddress(process.env.CFO_ADDRESS ?? '0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9');
roster.push({ role: 'cfo', address: cfoAddr });
dep.cfo = cfoAddr;
console.log(`${roster.length} names to create: ${roster.map((r) => r.role).join(', ')}`);

// 1. one resolver for the whole fleet, admin = operator
const rd = cli(['resolver', 'deploy', operator.address]);
dep.resolver = getAddress(rd.resolver);
if (!rd.alreadyDeployed) await send('resolver', rd);
else console.log(`✓ resolver ${dep.resolver}`);
save();

// 2. register the parent (ENSv2 commit → wait 60 s → reveal, paid in the registrar's ERC-20)
const avail = cli(['available', PARENT]);
if (avail.available) {
  const price = cli(['price', PARENT]);
  const need = BigInt(price.total) + 1_000_000n;
  const token = getAddress(price.paymentToken);
  const have = await pub.readContract({ address: token, abi: erc20Abi, functionName: 'balanceOf', args: [operator.address] });
  if (have < need && ENS_CHAIN === 'sepolia') {
    await send('mint-test-usdc', { to: token, data: encodeFunctionData({ abi: parseAbi(['function mint(address,uint256)']), functionName: 'mint', args: [operator.address, need] }) });
  }
  await send('approve-registrar', { to: token, data: encodeFunctionData({ abi: erc20Abi, functionName: 'approve', args: [ENS_V2.ethRegistrar, need] }) });
  const secretFile = DEPLOYMENT_FILE.replace(/\.json$/, '.secret');
  let commit: any;
  if (existsSync(secretFile)) commit = JSON.parse(readFileSync(secretFile, 'utf8'));
  else {
    commit = cli(['register', 'commit', PARENT, '--owner', operator.address, '--resolver', dep.resolver!]);
    if (!DRY) writeFileSync(secretFile, JSON.stringify(commit), { mode: 0o600 });
  }
  await send('commit', commit);
  if (!DRY) {
    console.log('waiting 65 s for the commitment to age…');
    await new Promise((r) => setTimeout(r, 65_000));
  }
  const reveal = cli(['register', 'reveal', PARENT, '--owner', operator.address, '--resolver', dep.resolver!, '--secret', commit.secret]);
  await send('register', reveal);
} else console.log(`✓ ${PARENT} is registered`);

// 3. a subregistry under the parent, so agents can be spawned as subnames
const sd = cli(['subregistry', 'deploy', PARENT, '--deployer', operator.address]);
if (!sd.alreadySet) {
  dep.subregistry = getAddress(sd.subregistry ?? sd.registry ?? sd.address);
  await send('subregistry-deploy', sd);
  await send('subregistry-set', cli(['subregistry', 'set', PARENT, '--registry', dep.subregistry!]));
} else console.log('✓ subregistry set');
save();

// 4. one subname per agent, owned by that agent's own wallet
for (const a of roster) {
  const name = agentName(a.role);
  dep.agents![a.role] = { name, address: a.address };
  const who = cli(['whois', name]);
  if (who.owner && /^0x[0-9a-fA-F]{40}$/.test(who.owner) && BigInt(who.owner) !== 0n) { console.log(`✓ ${name}`); continue; }
  await send(`subname-${a.role}`, cli(['subname', 'create', name, '--owner', a.address, '--resolver', dep.resolver!]));
}
save();

// 5. records the operator owns: addresses and payment preference (the CFO can never change these)
const calls: Hex[] = [];
calls.push(...recordCalls(PARENT, staticRecords({ role: 'company', address: getAddress(snap.snapshot.owner ?? cfoAddr) }, true)));
for (const a of roster) calls.push(...recordCalls(agentName(a.role), staticRecords(a)));
await send('records', { to: dep.resolver!, data: encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'multicall', args: [calls] }) });

// 6. Enhanced Access Control: the CFO may write only the records it keeps current
const grants: Hex[] = [];
const parentDns = dnsEncode(PARENT);
for (const key of CFO_KEYS.text) grants.push(encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'grantSetterRoles', args: [encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'setText', args: [parentDns, key, ''] }), cfoAddr] }));
for (const key of CFO_KEYS.data(roster.map((r) => r.address))) grants.push(encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'grantSetterRoles', args: [encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'setData', args: [parentDns, key, '0x'] }), cfoAddr] }));
await send('cfo-roles', { to: dep.resolver!, data: encodeFunctionData({ abi: RESOLVER_ABI, functionName: 'multicall', args: [grants] }) });
void ROLE;

// 7. gas for the CFO's record updates (mainnet: 0.002 ETH, about a dozen updates at today's gas)
{
  const [floor, topUp] = ENS_CHAIN === 'sepolia' ? [20_000_000_000_000_000n, 50_000_000_000_000_000n] : [1_000_000_000_000_000n, 2_000_000_000_000_000n];
  const cfoBal = await pub.getBalance({ address: cfoAddr });
  if (cfoBal < floor) await send('cfo-gas', { to: cfoAddr, data: '0x', value: topUp });
}
save();
console.log(`done. ${ENS_V2.app}/${PARENT}`);
