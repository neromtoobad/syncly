// What /api/agents serves: the fleet as ENS names, each with its live record of work.
// The page also resolves every name straight from ENS in the browser, so this is a convenience
// copy, not the source of truth.
import { ENS_CHAIN, ENS_V2, PARENT, ensDeployment } from './config.ts';
import { ROLE_INFO, agentName } from './records.ts';
import { agentContext, ensSyncStatus } from './sync.ts';

const ORDER = ['cfo', 'researcher', 'scout', 'reader', 'analyst', 'investigator', 'writer', 'illustrator', 'producer', 'auditor', 'messenger'];

export async function agentsView() {
  const dep = ensDeployment();
  const roles = dep ? Object.keys(dep.agents) : Object.keys(ROLE_INFO);
  roles.sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
  return {
    parent: PARENT,
    chain: ENS_CHAIN,
    chainId: ENS_V2.chainId,
    deployed: !!dep,
    resolver: dep?.resolver ?? null,
    universalResolver: ENS_V2.universalResolver,
    app: `${ENS_V2.app}/${PARENT}`,
    explorer: ENS_V2.explorer,
    txs: dep?.txs ?? {},
    sync: ensSyncStatus() ?? null,
    agents: roles.map((role) => ({ ...agentContext(role), address: dep?.agents[role]?.address ?? null, app: `${ENS_V2.app}/${agentName(role)}` })),
  };
}

export async function agentView(role: string) {
  const dep = ensDeployment();
  if (!(role in ROLE_INFO) && !dep?.agents[role]) return undefined;
  return { ...agentContext(role), address: dep?.agents[role]?.address ?? null, chain: ENS_CHAIN, resolver: dep?.resolver ?? null, app: `${ENS_V2.app}/${agentName(role)}` };
}
