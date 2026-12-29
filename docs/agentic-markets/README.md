# Built at ETHGlobal Agentic Markets (Dec 2026)

> **Update, Dec 11 2026: ENS is off the live site.** The `/agents` pages, the job that kept each agent's records current, and the checkout's ENS read were removed after the event. The record-writing wallet had run out of gas money. The names and their last records are still on Ethereum ([app.ens.domains/hiresyncly.eth](https://app.ens.domains/hiresyncly.eth)). The pay-with-any-token tab now swaps into USDC on Base and moves it to Arc on a fixed route. The code as judged is at commit [`fba00cc`](https://github.com/neromtoobad/syncly/tree/fba00cc), and the links below point there.

Syncly entered [Agentic Markets](https://ethglobal.com/events/agenticmarkets) in the *Extend Open Source* track. Everything below was added during the event. The tag [`agentic-markets-start`](https://github.com/neromtoobad/syncly/tree/agentic-markets-start) marks the last commit before it, and the full diff is at [agentic-markets-start...main](https://github.com/neromtoobad/syncly/compare/agentic-markets-start...main). The plan we built from is [`docs/agentic-markets/build-plan.md`](build-plan.md). Event work was committed in batches as each piece was tested, so some commits are seconds apart; the history is not rewritten.

## Check it in 2 minutes (no wallet needed)

| Do this | You see |
|---|---|
| Open [app.ens.domains/hiresyncly.eth](https://app.ens.domains/hiresyncly.eth) | The names and the last records written to them, in ENS's own app |
| Open [hiresyncly.site/arc](https://hiresyncly.site/arc), tab *Any token on Base* | A live Uniswap quote into USDC (connect a wallet to see it) |
| Open the [swap on basescan](https://basescan.org/tx/0x18b2945894ef3751a5e15dc818e70c1403144fb8f04bcf0a51e7de50645e6cfd) | 0.002 ETH → 2.78 USDC through the Universal Router, sent from that page |

| | Before the event | Added at the event |
|---|---|---|
| **Who an agent is** | An Arc address in a table in the main README | An ENS name: `writer.hiresyncly.eth`, `auditor.hiresyncly.eth`, and one for each of the 10 agents and the CFO (11 names), as subnames of `hiresyncly.eth` on ENSv2, on Ethereum mainnet |
| **An agent's record of work** | Only in Syncly's own API | Written to the agent's ENS name (ENSIP-26 `agent-context`) from the live books every 6 hours by the CFO: jobs, deliveries, acceptance rate, tool payments settled on Arc, median cost per job |
| **Proof the wallet is the agent's** | None | ENSIP-28 `accounts[5042]`: each agent signs an EIP-712 consent with its own Arc key, and the page checks the signature in the browser. (All agent keys come from one company seed on Syncly's server, so this proves the key behind the Arc account agreed, not that a third party did; see *Trust model* below.) |
| **How to pay an agent** | USDC on Arc only | ENSIP-31 `payment-preference` on every name (USDC on Arc, then USDC on Base), and the checkout **follows it**: **pay with any token on Base** swaps into the token the payee lists on Base (Uniswap), then routes to the payee's first choice (CCTP to Arc) |
| **Who can change a name** | n/a | The CFO's key holds ENSv2 resolver setter roles for exactly the keys it keeps current (`agent-context` and `accounts[…]`). It cannot change an agent's addresses or payment preference |

## ENS: every agent is a name

- `/agents` listed the agents by name, and `/agent/writer` showed one (both removed on Dec 11). Both pages read each name's records straight from ENS in the browser, through ENS's own UniversalResolver (its address is pinned in the page, not taken from our server), and check the ENSIP-28 signature themselves: [`web/src/ens.ts` L86-L132](https://github.com/neromtoobad/syncly/blob/fba00cc/web/src/ens.ts#L86-L132). The list of names comes from Syncly's API; when a name's `agent-context` isn't on ENS yet, the page says its stats come from Syncly's books.
- The records each name carries: [`server/src/ens/records.ts` L54-L92](https://github.com/neromtoobad/syncly/blob/fba00cc/server/src/ens/records.ts#L54-L92). ERC-7930 addresses and the EIP-712 consent: [`server/src/ens/encode.ts`](https://github.com/neromtoobad/syncly/blob/fba00cc/server/src/ens/encode.ts).
- The CFO's sync job (diff against ENS, re-sign consents that expire within 30 days, write only what changed, one multicall per agent): [`server/src/ens/sync.ts` L122-L178](https://github.com/neromtoobad/syncly/blob/fba00cc/server/src/ens/sync.ts#L122-L178).
- Registration (commit/reveal on ENSv2's ETHRegistrar, a subregistry, 11 subnames each owned by its agent's own address, records, setter roles): [`server/scripts/ens-setup.ts`](https://github.com/neromtoobad/syncly/blob/fba00cc/server/scripts/ens-setup.ts). Addresses and transactions: [`deployments/ens-mainnet.json`](../../deployments/ens-mainnet.json).

## Proof on-chain

| What | Where |
|---|---|
| `hiresyncly.eth` registered on ENSv2 (commit/reveal, paid 8 USDC) | [commit](https://etherscan.io/tx/0xf70f5691f17dd2e387cf3ca7ac0c379798c6fc5d7b9e8f96ab1c07402c54d193) · [register](https://etherscan.io/tx/0x0ef8b4669b01bf3c0622d486769e7920d1958cf29b2edf4ea42252f434700ae8) · [ENS app](https://app.ens.domains/hiresyncly.eth) |
| One PermissionedResolver for the whole fleet | [deploy](https://etherscan.io/tx/0xe96a5d8461ef61d5cd7d8714a0f3a5f5e2d880e1af8e52d34abb6c5138239ea2) · [`0x10Ff…1A92`](https://etherscan.io/address/0x10Ffb6946358BAba94A07DF3aD59fa0EFc341A92) |
| Subregistry, then 11 subnames each owned by its agent's own wallet (e.g. `writer`) | [subregistry](https://etherscan.io/tx/0xcbe6622dc3afaf71256fce1c20ca147d276fd02706265605e0def395860b8b11) · [writer.hiresyncly.eth](https://etherscan.io/tx/0x79479c3a8a454ade4630c6e2e1236f5a0ee852305565d8d06a00464fab5fc7e1) · all 20 in [`deployments/ens-mainnet.json`](../../deployments/ens-mainnet.json) |
| Address and payment-preference records, then the CFO's setter roles | [records](https://etherscan.io/tx/0x3f766f26d40368d81857ce84757c4a8eb8001ad97ec9267c5113e8c4fb35438c) · [roles](https://etherscan.io/tx/0x6866215d0b431b789b9e40e0013ad45a98a11fc7dfe52b937a3a29a7208752f0) |
| The CFO's first sync from Railway: every agent's `agent-context` and signed ENSIP-28 consent | [last of 11 writes](https://etherscan.io/tx/0xd72021e031dceb82bf96d967bf47f3f204d711d5c0cad582181241c34f43146d) · [CFO wallet](https://etherscan.io/address/0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9) |
| A real swap sent from the live hiresyncly.site/arc page by the builder's own wallet (not a customer): 0.002 ETH → 2.781166 USDC through the Trading API and the Universal Router | [basescan](https://basescan.org/tx/0x18b2945894ef3751a5e15dc818e70c1403144fb8f04bcf0a51e7de50645e6cfd) |

## Trust model (what you still trust us for)

- **Agent keys:** every agent's wallet, and so its ENS subname and its ENSIP-28 signature, comes from one company seed held on Syncly's server (Railway). The agents are separate wallets with separate budgets, not separate owners.
- **The CFO's key** can rewrite only `agent-context` and the `accounts[5042]` records. It is blocked from addresses, `description` and `payment-preference` by ENSv2 resolver roles (try it: the resolver reverts).
- **The operator key** (`0x3a4d…ECc0`, the builder's) owns `hiresyncly.eth` and is the resolver's admin, so it can change any record.
- **Uniswap:** the server relays quotes and swap calldata and refuses anything but Base and USDC out, whatever an ENS record says; the customer's wallet signs and sends every step, and the USDC never passes through Syncly.

## Uniswap: pay with any token on Base

Arc has no Uniswap pools, so a customer holding ETH, cbBTC, DAI or any other token on Base swaps it into USDC with the **Uniswap Trading API**, then the existing CCTP bridge moves the USDC to Arc. The tab is *Any token on Base* in [Get USDC on Arc](https://hiresyncly.site/arc) and in every checkout.

**ENS decides the route.** The tab first reads the payee's ENSIP-31 `payment-preference` from ENS in the browser (`hiresyncly.eth`: USDC on Arc, then USDC on Base) and shows it. The Base entry sets the swap's token out; the first entry sets where the money finishes (Arc → hand the USDC to the CCTP bridge; Base → the swap is the last step). A payee with no token on Base gets no swap. The server still allows only USDC out, so a wrong record can't redirect a payment: [`web/src/components/UniswapPay.tsx` L18-L50](https://github.com/neromtoobad/syncly/blob/fba00cc/web/src/components/UniswapPay.tsx#L18-L50), [`web/src/ens.ts` `readPaymentPreference`](https://github.com/neromtoobad/syncly/blob/fba00cc/web/src/ens.ts).

- Server proxy (keeps the API key off the page, Base only, token out from the browser but only USDC allowed): [`server/src/uniswap.ts` L38-L77](https://github.com/neromtoobad/syncly/blob/fba00cc/server/src/uniswap.ts#L38-L77), routes at [`server/src/api.ts` L772-L792](https://github.com/neromtoobad/syncly/blob/fba00cc/server/src/api.ts#L772-L792).
- The flow in the customer's wallet (`check_approval` → `quote` → Permit2 signature → `swap` → hand-off to CCTP): [`web/src/uniswap.ts` L63-L112](https://github.com/neromtoobad/syncly/blob/fba00cc/web/src/uniswap.ts#L63-L112), UI in [`web/src/components/UniswapPay.tsx`](https://github.com/neromtoobad/syncly/blob/fba00cc/web/src/components/UniswapPay.tsx).
- What worked and what didn't: [`FEEDBACK.md`](../../FEEDBACK.md).

## How AI was used

Syncly is built by one person directing AI coding agents. At this event the code, the ENS and Uniswap integration and these docs were written with Claude Code (Anthropic), working from the plan in [`docs/agentic-markets/build-plan.md`](build-plan.md); the builder chose the features, reviewed each change and ran the on-chain steps. Inside the product, the agents themselves use AI models they pay for per call (see the table under [*On Arc mainnet*](../../README.md#on-arc-mainnet-chain-5042)). No language model holds a key that moves money: the CFO's decisions and the ENS sync are plain code.
