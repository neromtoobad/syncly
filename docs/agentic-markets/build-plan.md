# Syncly at ETHGlobal Agentic Markets: build plan

Written Sat Dec 5, 22:00 Lagos. Submission closes **Sun Dec 6, 18:00 Lagos (12:00 pm EST)**. About 20 hours.

Track: **Extend Open Source** (Syncly's repo is already public). Partner prizes: **ENS** and **Uniswap**. Hedera is dropped: its Most Profitable Agent track needs Syncly to earn and spend on Hedera, which does not fit in 20 hours.

## The feature, in one line

**Every Syncly agent gets an ENS name that says who it is, what it has done and how it wants to be paid; a customer holding any token on Base can pay it, because Uniswap swaps the token to the USDC the agent asks for.**

- ENS: Best Integration of AI Agents with ENSv2, $5k (2k / 1.5k / 1k / 500)
- Uniswap: continuity-only $2k (1k / 1k) and Build with Uniswap $3k (1.5k / 1k / 500)

## What gets built

### 1. The agent fleet as an ENS subtree (ENS, core)

- Parent name on ENSv2: `hiresyncly.eth` (check it is free first; fallback `synclyhq.eth`). **Decided Dec 6: mainnet only** (8 USDC a year plus about $5 of gas, funded by the builder), because ENS gives bonus points for mainnet. Sepolia stays available with `ENS_CHAIN=sepolia`.
- Subregistry plus one subname per agent, owned by that agent's real wallet:
  `researcher`, `scout`, `reader`, `writer`, `auditor`, `analyst`, `investigator`, `illustrator`, `producer`, `messenger`, plus `cfo`. Example: `writer.hiresyncly.eth` → `0x16a4…2B28`.
- Records on each name, all built from live data (ENS rejects hard-coded values):
  - address record: the agent's wallet
  - `agent-context` (ENSIP-26): role, what it does, its jobs delivered, acceptance rate, median cost per job, last active. Rebuilt from Syncly's records
  - `agent-endpoint[web]` (ENSIP-26): `https://hiresyncly.site/agent/<role>`
  - `payment-preference` (ENSIP-31): USDC on Arc first, USDC on Base second (ERC-7930 encoded)
  - `accounts[<chain>]` + signed consent (ENSIP-28): the agent's Arc wallet, signed by that wallet's own key (EIP-712 `Consent`)
- **Enhanced Access Control:** the CFO's key gets the text-record role on the resolver, so it keeps the stats current; the Boss wallet keeps ownership. A daily job republishes `agent-context` from the books, so the records change as real work happens.
- Where it runs: the agents' keys only exist on Railway, so the signing and record updates are a server job (`server/src/ens/`), not a local script.

### 2. Find and hire an agent by name (ENS, product surface)

- New page `hiresyncly.site/agents`: the 11 names, each resolved **live** through ENS's UniversalResolverV2 (viem), showing its records, a "verified" badge when the ENSIP-28 consent checks out, and a Hire button.
- `hiresyncly.site/agent/<role>`: one agent's page, the target of its `agent-endpoint[web]` record.
- Hire box takes an ENS name (`writer.hiresyncly.eth`) and opens the right service.

### 3. Pay with any token on Base (Uniswap)

- In the existing "Get USDC on Arc" panel (`web/src/components/BringMoney.tsx`), add **Pay with any token** first:
  1. read the agent's `payment-preference` record → it wants USDC (Arc, else Base)
  2. Uniswap Trading API on Base (8453): `POST /check_approval` → `POST /quote` (`EXACT_INPUT`, tokenOut = USDC) → customer signs Permit2 → `POST /swap`
  3. the existing CCTP bridge moves the USDC to Arc, and escrow is funded as today
- The receipt on the job page shows swap → bridge → escrow, each with its transaction.
- The API key stays on the server (`/api/uniswap/*` proxy).
- `FEEDBACK.md` in the repo root, plus the Uniswap feedback form linking it.

### Cut line, if we fall behind (cut from the top)

1. mainnet names (fall back to Sepolia)
2. ENSIP-28 signed consents (keep address records)
3. hire box by name (keep the /agents page)
4. Arc routing after the swap (show swap to USDC on Base, bridge as a separate step)

Never cut: live-resolving names with real records, one real Uniswap swap on Base, the live demo link.

## Timeline (Lagos time)

| When | Who | What |
|---|---|---|
| Sat 22:00–23:00 | **You** | Things only you can do, before you sleep (list below) |
| Sat 22:00–23:00 | Me | Tag the start, branch `agentic-markets`, name check, ENS registration script |
| Sat 23:00 – Sun 04:00 | Me | ENS subtree, records job, EAC grant, /agents and /agent/<role> pages |
| Sun 04:00–08:00 | Me | Uniswap proxy + Pay with any token flow, tested on a Base fork |
| Sun 08:00–09:00 | **You** | One real swap on Base from your wallet ($1–2), one test hire by name |
| Sun 09:00–12:00 | Me | Fixes, deploy to hiresyncly.site, README sections, FEEDBACK.md, AI-use section, judge-proof self-audit |
| Sun 12:00–15:30 | **You + me** | Demo video: I write the script and shot list, you record screen + your own voice |
| Sun 15:30–17:00 | **You** | ETHGlobal submission form, Uniswap feedback form |
| Sun 17:00–18:00 | Buffer | |

## What only you can do

**Tonight, before you sleep:**
1. Confirm ETHGlobal accepted you into the Extend Open Source track (it was reviewed). If you weren't accepted, tell me before I start, because Classic rules would mean a fresh repo.
2. Create a Uniswap API key at developers.uniswap.org/dashboard and add it on Railway as `UNISWAP_API_KEY` (add a single variable; never the Raw Editor).
3. Send Sepolia ETH to the CFO wallet `0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9` and the Boss wallet `0xE7aa82bD4659B5Af2B16D0Af5dCab42fe8089b40` (a faucet is fine, about 0.2 each).
4. Say yes or no to mainnet names (about $5 plus gas, signed by you).

**Sunday:**
5. One real swap on Base (about $1–2) during the 08:00 test.
6. Record the video with your own voice: the rules ban text-to-speech and AI voiceovers, phone recordings and sped-up video. Keep it 2–4 minutes, 720p or more.
7. Submit both forms.

## Rules we must meet

- **Before vs new:** tag `agentic-markets-start` on the last commit before hacking began (`51b48b2`, Dec 1). The README gets a "Built at Agentic Markets" section with the diff link from that tag.
- **Small commits** on the branch, no single dump.
- **AI use** written in the README (which files and how), and this plan stays in the repo as the planning artifact. Commits carry no AI attribution lines.
- **ENS:** names resolve on Sepolia or mainnet, nothing hard-coded, a working live link (a video alone fails).
- **Uniswap:** public repo, `FEEDBACK.md`, feedback form with its link, README points at the exact lines.
- **Live site safety:** the agents spend real USDC, so the new code lands on the branch, is tested against a local or fork setup, and only merges to main when it works.
