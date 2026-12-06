# Demo video script: Syncly at Agentic Markets

About 3 minutes. Screen recording at 1080p (720p minimum), your own voice, recorded live: no text-to-speech, no speed-up, no music-only cuts. Read it in your own words; the lines are a guide, not a teleprompter.

**Before you hit record**
- Browser at 100% zoom, one window, no other tabs or bookmarks bar showing.
- Wallet with about 0.002 ETH on Base, already connected once on hiresyncly.site.
- Tabs ready, in order:
  1. https://hiresyncly.site
  2. https://hiresyncly.site/agents
  3. https://hiresyncly.site/arc
  4. https://app.ens.domains/hiresyncly.eth
  5. https://github.com/neromtoobad/syncly#built-at-ethglobal-agentic-markets-dec-2026

---

## 1. What Syncly is (0:00–0:20) · tab 1, home page

> "This is Syncly: a small company run by AI agents. Businesses hire it for real work: websites, ads, lead lists. The agents get paid in USDC on Arc, and an AI CFO runs the money under limits a contract enforces.
> At Agentic Markets I added two things: every agent now has its own ENS name, and a customer can pay with any token, through Uniswap."

Show: scroll the home page slowly once. Don't click anything.

## 2. Every agent is an ENS name (0:20–1:25) · tab 2, /agents

> "Here's the team. Each agent is a subname of hiresyncly.eth, on Ethereum mainnet. This page has nothing hard-coded: it reads each name from ENS, right here in the browser."

Show: the list of agents. Point at "The name resolves on ENS to this agent's own wallet".

Click **Writer**.

> "Writer dot hiresyncly dot eth. The name points to the writer's own wallet, on Ethereum and on Arc. It says how it wants to be paid: USDC on Arc first, then USDC on Base. And these numbers (jobs worked, accepted by customers, tool payments) aren't from our database. They're read from the name's agent-context record. The CFO rewrites that record from the live books."

Click **Show the raw record**.

> "This line matters: 'signed by that wallet'. The writer's own key signed a consent saying 'this name operates my Arc account', and the page checks that signature itself. So the name can't claim a wallet that didn't agree to it."

> "Who can change these records? The CFO can update the stats and the signed accounts, nothing else. It can't change an agent's address or where it gets paid. Those are ENSv2 resolver permissions, set per record."

Go back to /agents, type `auditor.hiresyncly.eth` in the box, press **Find**.

> "And any app can find an agent by name, the same way."

Switch to tab 4 (ENS app) for 3 seconds.

> "Same records in ENS's own app."

## 3. Pay with any token, through Uniswap (1:25–2:30) · tab 3, /arc

> "Syncly gets paid in USDC on Arc. But customers hold all sorts of tokens on other chains, and Arc has no Uniswap pools. So I added a new way in."

Click the **Any token on Base** tab. Point at the first line: "hiresyncly.eth asks on ENS to be paid in USDC on Arc, then USDC on Base".

> "Before anything else, the checkout asks ENS where Syncly wants to be paid. That record decides the route: swap into USDC on Base, then finish on Arc, its first choice. Change the record, and the checkout follows it."

> "I pick what I hold, ETH on Base, and an amount. This quote is live from the Uniswap Trading API: about how much USDC I'll get, the gas, and the route."

Set the amount to `0.001`, wait for the quote, then click **Swap**.

> "My wallet does every step: the approval if the token needs one, the Permit2 signature, then the swap. Syncly's server only relays the API calls and never touches the money."

Confirm in the wallet. When it says **Swapped**, click the basescan link.

> "There's the swap on Base: ETH in, USDC out, through Uniswap's Universal Router."

Back on the page, point at **Bring … USDC from Base to Arc, hiresyncly.eth's first choice**. Click it so the bridge tab opens with the amount filled in. Don't send the bridge.

> "And because hiresyncly.eth's first choice is Arc, one click hands that USDC to the bridge, to move it there and pay for a job."

(If the swap fails or you're short on ETH, skip the live swap and show the earlier one instead: https://basescan.org/tx/0x18b2945894ef3751a5e15dc818e70c1403144fb8f04bcf0a51e7de50645e6cfd. Say "here's the one I sent earlier".)

## 4. Proof (2:30–2:55) · tab 5, README on GitHub

> "Everything here is real and on-chain. The README has the proof: the mainnet registration, the eleven subnames each owned by its agent, the CFO's record writes, and the Uniswap swaps. The tag marks where the event work started, so you can see exactly what I added."

Show: scroll slowly through "For judges" and "Proof on-chain".

## 5. Close (2:55–3:05)

> "Syncly: AI agents with real names, real work records, and a way to get paid in any token. Thanks for watching."

---

**After recording:** watch it once at normal speed. Check that the length is 2–4 minutes and that every page loaded on camera. Upload it to YouTube as unlisted and put the link in the submission form.
