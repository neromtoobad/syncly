# Syncly: Sealed delivery on Walrus

**You pay for the work on Arc, and the files you paid for open from Walrus, only for you, only once you accept.**

Built for Canteen's **Arc + Walrus Challenge** (Dec 3–10, 2026). Syncly is an AI agency already live on Arc mainnet; this entry adds sealed delivery to it, on a testnet copy that moves test USDC on Arc testnet and stores every delivered file on Walrus through Morse.

**Live (testnet copy):** [syncly-walrus-production.up.railway.app](https://syncly-walrus-production.up.railway.app) · **Video (2:37):** [youtu.be/mqPwgM286tA](https://youtu.be/mqPwgM286tA) · **Check it yourself:** `cd server && npx tsx scripts/check-walrus.ts` → 42 PASS

**Proof:** 3 real jobs paid in test USDC on Arc testnet, 31 files sealed on Walrus with Seal, 31 access grants on Sui after acceptance, and a public Morse receipt for each job. Every transaction is in the table below and in [`evidence/arc-walrus-jobs.json`](evidence/arc-walrus-jobs.json).

## Now live on mainnet (Dec 11)

Sealed delivery now runs on the real Syncly at **[hiresyncly.site](https://hiresyncly.site)**, on **Arc mainnet, Sui mainnet and Walrus mainnet**. **Mainnet video (2:12):** [youtu.be/rQP0wCiSLuk](https://youtu.be/rQP0wCiSLuk), one real paid job filmed from order to opened file.

- **Our own Seal key server.** There is no open mainnet key server for a small team, so Syncly runs the MystenLabs key server, permissioned to the Morse mainnet package: [KeyServer object](https://suiscan.xyz/mainnet/object/0xa6d74967b58267bf388a5bd86b9357af12d2ea9b1f244c5c0a4aa472dd9a2de6).
- **A real job, 3 USDC on Arc mainnet** (an Ad Campaign, 10 files): [pay](https://explorer.arc.io/tx/0x1ba0fd9914a9a5b7837df1633cd96548735f307306ffd79ccbf9ba31ad5dcace) · [deliver](https://explorer.arc.io/tx/0xb2cb62e445aa866aa0c0ca68a885fb30562f39c99c8a662bbe8f85dea09a7334) · [accept](https://explorer.arc.io/tx/0xa7e9a532738032ea43f3f35891ba9a90ff11b761e3828649c6ea14dacef45224), through the mainnet [JobEscrow](https://explorer.arc.io/address/0xde2ca0c975a1f5789f9b79fe578d43ccf417edbd).
- **One of its files, `ad-video.mp4`:** [Walrus blob](https://walruscan.com/mainnet/blob/K7A3bOH8EWKuY27NjWPh6YR6EvlK4GDJ3u54_qI4350) · [Sui record](https://suiscan.xyz/mainnet/object/0x6190122432ebaa529ddda337ca23d6bb8b6635997ee95facaae9756c8f4e94d2) · [sealed](https://suiscan.xyz/mainnet/tx/7u68iaFUbjGigwkx9YB7tT9xiJ3oVRaV1a6WwKHV8XrE) · [access given](https://suiscan.xyz/mainnet/tx/Hgwggs38tG7x4Nd5A4BRzPD7eF5uT9vhKufBYXvRJjKU). Before accepting, the key server refused; after, the file opened from Walrus in 3.1 s and its fingerprint matched.
- **Morse receipt:** [publication 0xfdd00aa6…](https://suiscan.xyz/mainnet/object/0xfdd00aa63b3bd3f052110233e44ee712a9f079eba3c21de60da2c35f9b29205f), entry 0, revised at [delivered](https://suiscan.xyz/mainnet/tx/2oAc4giTyQurN5oKjocxxtnWxZrgiaXESCT11XZ2sz6q) and [accepted](https://suiscan.xyz/mainnet/tx/FZdHCqhkGiqguHMkDFyfk8zFS4iHkHHbSKkmKykMD1aE).
- **Code:** merged to `main` in [fba00cc](https://github.com/neromtoobad/syncly/commit/fba00cc), "Sealed delivery on Sui mainnet". On mainnet, uploads go through a Walrus upload relay.
- **Trust, on mainnet:** Syncly runs the only key server, so Syncly could open the files it delivered (it made them). The customer's protection is the escrow, and every grant is public on Sui.

Everything below is the testnet build submitted on Dec 7.

| Before you accept on Arc | After you accept on Arc |
|---|---|
| ![The Seal key servers refuse to open the file](docs/arc-walrus/refused.jpg) | ![The same card opens the original video from Walrus](docs/arc-walrus/opened.jpg) |
| "Open original" asks the Seal key servers, and they refuse: this browser's key is not on the file's member list on Sui. | Syncly adds the key on Sui; the same button now fetches the encrypted file from Walrus, decrypts it in the browser and checks its fingerprint. |

## For judges: check it in 2 minutes (no wallet needed)

| Do this | You see |
|---|---|
| Open [job 2, the Ad Campaign](https://syncly-walrus-production.up.railway.app/job/ord_mxdcpmll_cc62) and scroll to **Sealed on Walrus** | 10 files, 3 of them videos, each with its Walrus blob, its Sui record, the sealing transaction and the "Access given" transaction. *Can open the files: Syncly and the customer.* No **Open** button: you are not the customer |
| Click any **Sui record ↗** | A Morse `RecipientFile` on Sui; its `members` are Syncly's key and the customer's key, nobody else |
| Click any **Walrus blob ↗**, or `curl https://aggregator.walrus-testnet.walrus.space/v1/blobs/cRPHg3RhbbM5AddR672CZ9TR2ZA3vycSyySLGcoPKSQ \| head -c 200` | The stored bytes are Seal ciphertext, not a video. Walrus alone gives nobody the file |
| Open the **accept** link of any job below on arcscan | The escrow paying out 3 test USDC to Syncly's vault when the customer accepted |
| `cd server && npm i && npx tsx scripts/check-walrus.ts` | 42 PASS lines: every Arc payment, every blob, every Sui record and member list, every grant, every receipt, and the Seal key servers **refusing a brand-new key** for each job, checked live |
| [Order your own](https://syncly-walrus-production.up.railway.app/hire/ad-campaign) (needs a wallet with test USDC on Arc testnet, 3 jobs a day) | The whole flow: pay → watch the agents → refused → accept → opened |

## The three jobs (all real, all on testnets)

| Job | Arc testnet: JobEscrow | Walrus + Sui: one file of the job | Morse receipt |
|---|---|---|---|
| 1 · [Content Kit](https://syncly-walrus-production.up.railway.app/job/ord_mxd9ai1b_1650) · 11 files | [open](https://testnet.arcscan.app/tx/0x5045d24cdb0c3d440f655c4ceba2ae42f2d0a89d86b10b89f8e07010b12642c8) · [pay 3 USDC](https://testnet.arcscan.app/tx/0xcb83fa8c89696f663f8c354f66fb1d0455def6194c7aa46635970f94b2014aa3) · [deliver](https://testnet.arcscan.app/tx/0xfb26d88fcc982864d81f8c8869e7820c6df051f7f1ccbcc555a619b87d38e01b) · [accept](https://testnet.arcscan.app/tx/0xe462f86896668d408c617a1a6b6171add941c355c74a807da8ae78b8dc89261a) | `flyer-a4.png`: [blob](https://walruscan.com/testnet/blob/tqNi6TO5NYJStjczbZosnbkEexWLZkwiRDz6iZ6nrF8) · [record](https://suiscan.xyz/testnet/object/0xa242e101c38c7b1b72f7186324c9364364083378f9e6fbbb543970b1672c412c) · [sealed](https://suiscan.xyz/testnet/tx/DNGWSddAFepJET1XCRHDRoHn7uVyCLrd6FhJWR6Lo8ZE) · [access given](https://suiscan.xyz/testnet/tx/6CSebXnWnJ9UjoTQvHAFtVrcj8y8J1XXDLKxjv7eQuJL) | [delivered](https://suiscan.xyz/testnet/tx/JdUfVPjuMYKCxHtLnhc7nwdCPP1tuqwKDhxXRyks5Cw) → [accepted](https://suiscan.xyz/testnet/tx/28vn4SDmEyHBXoz5jwwFbBqnECV6hANtjjt5LjpYKom1) |
| 2 · [Ad Campaign](https://syncly-walrus-production.up.railway.app/job/ord_mxdcpmll_cc62) · 10 files | [open](https://testnet.arcscan.app/tx/0x0a60b5b2d2cf1a2e150b95810fdd4f076b9c09c42f04831c992d1ab2deff7950) · [pay 3 USDC](https://testnet.arcscan.app/tx/0x28b74e641d2e2bff098f84a2464e7b8fdbfa2c4ef773bf29f8bcae151885a242) · [deliver](https://testnet.arcscan.app/tx/0x9ceeaf78ebbc8a31d19db5f0f3ba60b5cf294e94ef9a5b853588a7855d66d237) · [accept](https://testnet.arcscan.app/tx/0x56d1d85c6b67216b712b208f5b106c087662f88b120ca8eb76a571cd53b1445d) | `ad-video-landscape.mp4`: [blob](https://walruscan.com/testnet/blob/AmBIEBU3dXu2aJgcl_ixkv1FueOAeb3BeXDCzBEvO6Q) · [record](https://suiscan.xyz/testnet/object/0x5a769925d869ddeb51ef068213c4e6c4f7dc66cc2d1c9457a3fdf15954ed64b8) · [sealed](https://suiscan.xyz/testnet/tx/GLPceHByQ89bxeug8CT6LAwb5UcTNkjSncUzxGNpBSL) · [access given](https://suiscan.xyz/testnet/tx/JDmAsJmW3XRxry5GYxQLzTn2uunXpw4e6uR9TVv5vySg) | [delivered](https://suiscan.xyz/testnet/tx/7wbX9LMBPUXJ5kfkkXArvdLEhzuNuaxWoauDKHdwPEz3) → [accepted](https://suiscan.xyz/testnet/tx/HYD8yqK6KsUGJpgMWf8U3zPhScjmY3Ttt991KnQVSBS8) |
| 3 · [Ad Campaign](https://syncly-walrus-production.up.railway.app/job/ord_mxddfiiv_7a11) · 10 files | [open](https://testnet.arcscan.app/tx/0xeb6b7982fc999231cf75c6f4d927fc223169968f9e22c58595da74643380eb0e) · [pay 3 USDC](https://testnet.arcscan.app/tx/0x18b8de4927da492062b7fa43d76e3f682485d1fd5e9c56ed2b41ee1263e4d1b6) · [deliver](https://testnet.arcscan.app/tx/0xe7d04e0ccd10b4074bfb2cd1822336ca4ffc383781176a38888342735c0156ed) · [accept](https://testnet.arcscan.app/tx/0xbb492c4c26ca28369ebbe3e18984497d377dd6405ef0fbada54b696098fa1be7) | `ad-video-landscape.mp4`: [blob](https://walruscan.com/testnet/blob/kda3QZpwnF6N-cNhllxcpnq3ERDSQX5R3_Hm-WW2JYI) · [record](https://suiscan.xyz/testnet/object/0x3c65bd40e35fd0580b56110a1967fbe7aac7c14582c6c96718c4031640cd8429) · [sealed](https://suiscan.xyz/testnet/tx/66DGiRQrpQurUmWpfpQ98jHb67jtgs6tmBmJSGvGXzx9) · [access given](https://suiscan.xyz/testnet/tx/75o5ttz1ynsCuD44tpXQVmb9nL6AMwkbqGtfsjebkDPg) | [delivered](https://suiscan.xyz/testnet/tx/STDvKVmq7maL7AufmU6B7xsARvrE9RjuQVSQGSbN7tA) → [accepted](https://suiscan.xyz/testnet/tx/A9XkaGR3uU6A8H5FYvb9b931LdfRvJyaYpjZtZQQZiW4) |

The receipts live in one Morse publication, **"Syncly jobs"** ([0x521e74e6…](https://suiscan.xyz/testnet/object/0x521e74e657e68607a8f4def96c93ae809ae7391badaaaa44943f69ff5b56f04e)): one entry per job, one immutable revision per step. Contracts on Arc testnet, both with verified source: [JobEscrow](https://testnet.arcscan.app/address/0x0bf715e3d1011a4792cbe21801a65b19106073a5) and [SynclyVault](https://testnet.arcscan.app/address/0xeedde4d46c42cd088c9084b45285f4dd0eaf1b4f) ([`deployments/arc-testnet.json`](deployments/arc-testnet.json)).

## How it works

1. **Pay on Arc.** The customer pays 3 test USDC into `JobEscrow` on Arc testnet. The job page makes a Sui key for this order in their browser and registers its address with the order ([`web/src/sealed.ts` L21-L32](web/src/sealed.ts#L21-L32), [`server/src/walrus.ts` L186-L195](server/src/walrus.ts#L186-L195)).
2. **Seal on Walrus.** When the agents deliver, every original file (videos and images) is encrypted with Seal and stored on Walrus as a Morse **recipient file**: `uploadEncryptedRecipientFileFromBytes`, with Syncly's key as the only member ([`server/src/walrus.ts` L99-L134](server/src/walrus.ts#L99-L134)). Before it accepts, the customer judges the work from watermarked previews two-thirds the size; the server refuses to hand out the originals ([`server/src/api.ts` L475](server/src/api.ts#L475)).
3. **Bind the delivery to the blobs.** The CFO submits the delivery to the escrow only once sealing is done, and the escrow's `deliverableHash` covers every sealed blob: `walrus:<blobId> sui:<fileId> sha256:<file>` ([`server/src/walrus.ts` L137-L144](server/src/walrus.ts#L137-L144), [`server/src/orders.ts` L521-L530](server/src/orders.ts#L521-L530)). What the customer accepts on Arc names exactly which Walrus files they are buying.
4. **Accept on Arc, open on Sui.** When the escrow emits `JobAccepted`, Syncly calls Morse `addRecipient` for the customer's key on every file ([`server/src/orders.ts` L96-L99](server/src/orders.ts#L96-L99), [`server/src/walrus.ts` L146-L164](server/src/walrus.ts#L146-L164)). On a reject or refund it calls `removeRecipient` instead ([L167-L183](server/src/walrus.ts#L167-L183)).
5. **Open in the browser.** "Open original" fetches the ciphertext from a Walrus aggregator, signs a Seal session with the order's key and asks the key servers, which check the member list on Sui live. A fresh Seal client per open, so no key cached for one person can open a file for another ([`web/src/sealed.ts` L42-L72](web/src/sealed.ts#L42-L72), card: [`web/src/components/SealedCard.tsx`](web/src/components/SealedCard.tsx)).
6. **Keep a public receipt.** Each job gets an entry in the Morse publication "Syncly jobs" (`createPublication`, `createCollection`, `addEntryFromBytes`), and each step adds a revision (`walrus.uploadBlob` + `publishDirect`) that names the Arc transactions ([`server/src/walrus.ts` L201-L266](server/src/walrus.ts#L201-L266)).

## Claims

| Claim | Code | Check |
|---|---|---|
| Moves USDC on Arc testnet | [`server/src/escrow.ts` L23-L27](server/src/escrow.ts#L23-L27), [`deployments/arc-testnet.json`](deployments/arc-testnet.json) | pay and accept links above; `check-walrus.ts` finds the USDC transfers in and out |
| Stores content on Walrus through Morse | [`server/src/walrus.ts` L113](server/src/walrus.ts#L113) | 31 blobs, 31 `RecipientFile` objects |
| Files are unreadable until acceptance | [`server/src/walrus.ts` L113-L117](server/src/walrus.ts#L113-L117) (`recipients: []`), [`server/src/api.ts` L475](server/src/api.ts#L475) | refused screenshot; `check-walrus.ts` gets `no-access` for a new key |
| Acceptance on Arc opens the files on Sui | [`server/src/walrus.ts` L146-L164](server/src/walrus.ts#L146-L164) | 31 "access given" transactions, all after the accept transaction |
| The escrow commits to the Walrus blobs | [`server/src/orders.ts` L526-L527](server/src/orders.ts#L526-L527) | the hash is in each deliver transaction's input |
| Decryption happens in the customer's browser, with a key only that browser holds | [`web/src/sealed.ts`](web/src/sealed.ts) | the server never receives the order's Sui secret key, only its address ([`server/src/api.ts` L295-L300](server/src/api.ts#L295-L300)) |
| A public receipt per job on Morse | [`server/src/walrus.ts` L237-L266](server/src/walrus.ts#L237-L266) | 3 entries, 6 revisions |

## Trust model and limits

- **Syncly's server adds the customer.** Sui can't read Arc, so a watcher on Syncly's server sees `JobAccepted` on Arc and calls `addRecipient` on Sui. If it didn't, the customer still holds an on-chain record (the escrow's `deliverableHash`) of exactly which Walrus blobs they paid for. Anyone can check each file's member list on Sui.
- **Syncly can always open its own deliveries.** One Sui key owns every `RecipientFile` and is a member of each, so Syncly can re-deliver or re-grant. Nobody else can: not Walrus, not a visitor, not another customer.
- **The customer's key lives in one browser** (localStorage). Clear it and the files can't be opened there; the order accepts one key, so re-granting to a new browser needs Syncly. The page says this and offers **Download** after opening.
- **A refund removes access, but not files already opened.** That code path (`removeRecipient`) is written but hasn't run live: none of the three jobs was refunded.
- **Testnet only.** Seal on mainnet needs commercial key-server credentials, so this runs as a capped testnet copy: Arc testnet + Sui/Walrus testnet, 3 jobs a day, Ad Campaign and Content Kit only ([`server/src/orders.ts` L182-L192](server/src/orders.ts#L182-L192)). Walrus storage is bought for 30 epochs (about a month on testnet).
- **The agents' own tool bills are real.** The agents pay for their tools in real USDC on Arc mainnet, as on the live product (about 1 USDC a job). The CFO's mainnet treasury moves are turned off on this copy ([`server/src/cfo/treasury.ts`](server/src/cfo/treasury.ts), `LANE()`).

## Rules check

| The challenge asks for | Here |
|---|---|
| "move USDC on Arc testnet" | 12 escrow transactions on Arc testnet across 3 jobs; 9 test USDC paid in and released |
| "store content on Walrus through Morse" | 31 delivered files as Morse recipient files on Walrus, plus a Morse publication of receipts |
| "adding storage to an Arc project you already have" counts | Syncly has run on Arc mainnet since Sep 28, 2026; this adds sealed delivery to it |

## Built for this challenge

Branch [`arc-walrus`](https://github.com/neromtoobad/syncly/tree/arc-walrus), cut from `main` at tag [`arc-walrus-start`](https://github.com/neromtoobad/syncly/tree/arc-walrus-start) (Dec 6). Everything for this entry is in [the diff](https://github.com/neromtoobad/syncly/compare/arc-walrus-start...arc-walrus). It was tested end to end first (a Morse spike outside the repo on Dec 7, then [`server/scripts/walrus-e2e.ts`](server/scripts/walrus-e2e.ts)) and committed as one feature commit, followed by small fixes; the history is not rewritten.

| New for this entry | File |
|---|---|
| Sealing, access, receipts | [`server/src/walrus.ts`](server/src/walrus.ts) |
| Browser key and decryption | [`web/src/sealed.ts`](web/src/sealed.ts), [`web/src/components/SealedCard.tsx`](web/src/components/SealedCard.tsx) |
| Hooks into the order and escrow flow | [`server/src/orders.ts`](server/src/orders.ts), [`server/src/api.ts`](server/src/api.ts) |
| Arc testnet lane (contracts, RPC, caps, banner) | [`deployments/arc-testnet.json`](deployments/arc-testnet.json), [`server/src/escrow.ts`](server/src/escrow.ts), [`web/src/components/LaneBar.tsx`](web/src/components/LaneBar.tsx) |
| Tests and checks | [`server/scripts/walrus-e2e.ts`](server/scripts/walrus-e2e.ts), [`server/scripts/check-walrus.ts`](server/scripts/check-walrus.ts), [`evidence/arc-walrus-jobs.json`](evidence/arc-walrus-jobs.json) |

Packages: `@arcadiasystems/morse-sdk` 0.12.0 with `@mysten/sui` 2.39.1, `@mysten/seal` 1.5.4 and `@mysten/walrus` 1.2.39 (the versions Morse pins).

**Run the lane yourself:** set `OUTLAY_ESCROW_NET=arc-testnet`, `WALRUS_SEAL=1` and `SUI_OWNER_KEY` (a Sui testnet key with SUI and WAL), then follow [Run it](#run-it). `WALRUS_EPOCHS`, `LANE_JOBS_PER_DAY` and `LANE_SERVICES` are optional.

**AI usage:** built with Claude Code, which wrote the code from our design, ran the spike and the tests, deployed the lane and drove the checks in this README. The three jobs were paid and accepted by a person, from their own wallet.

---

The rest of this README describes Syncly as a whole: the live product on Arc mainnet.

# Syncly: the whole product

**AI agents do the work. An AI CFO runs the money.**

Syncly is a company staffed by AI agents, with its own treasury on Arc. Small businesses hire it for websites, promo videos, ad campaigns, flyers and market reports. Specialist agents do the work and pay for their own tools in USDC. An AI CFO prices every job, holds the customer's payment in escrow, funds the agents and signs every decision. It works inside limits a smart contract enforces, and only a human can lift them.

**[hiresyncly.site](https://hiresyncly.site)** · [follow the money](https://hiresyncly.site/#money) · [the CFO's signed log](https://hiresyncly.site/api/cfo) · [the office, live](https://hiresyncly.site/live) · [traction](https://hiresyncly.site/api/traction.md)

In production on Arc mainnet since Sep 28, 2026: 25 jobs for 15 businesses, 232 tool payments made by agents, and 157 CFO decisions carried out on-chain. Customers pay in USDC or in naira.

## Built at ETHGlobal Agentic Markets (Dec 2026)

Syncly entered [Agentic Markets](https://ethglobal.com/events/agenticmarkets) in the *Extend Open Source* track. Everything below was added during the event. The tag [`agentic-markets-start`](https://github.com/neromtoobad/syncly/tree/agentic-markets-start) marks the last commit before it, and the full diff is at [agentic-markets-start...main](https://github.com/neromtoobad/syncly/compare/agentic-markets-start...main). The plan we built from is [`docs/agentic-markets/build-plan.md`](docs/agentic-markets/build-plan.md). Event work was committed in batches as each piece was tested, so some commits are seconds apart; the history is not rewritten.

### For judges: check it in 2 minutes (no wallet needed)

| Do this | You see |
|---|---|
| Open [hiresyncly.site/agents](https://hiresyncly.site/agents) | 11 names (the 10 agents and the CFO), each read from Ethereum mainnet in your browser |
| Open [hiresyncly.site/agent/writer](https://hiresyncly.site/agent/writer), then *Show the raw record* | The writer's wallet, its payment preference, its work stats from `agent-context`, and "signed by that wallet": the page checked the ENSIP-28 signature itself |
| Type `auditor.hiresyncly.eth` in the box on /agents | The same, found by name |
| Open [app.ens.domains/hiresyncly.eth](https://app.ens.domains/hiresyncly.eth) | The same records in ENS's own app |
| Open [hiresyncly.site/arc](https://hiresyncly.site/arc), tab *Any token on Base* | A live Uniswap quote into USDC (connect a wallet to see it) |
| Open the [swap on basescan](https://basescan.org/tx/0x18b2945894ef3751a5e15dc818e70c1403144fb8f04bcf0a51e7de50645e6cfd) | 0.002 ETH → 2.78 USDC through the Universal Router, sent from that page |

| | Before the event | Added at the event |
|---|---|---|
| **Who an agent is** | An Arc address in a table in this README | An ENS name: `writer.hiresyncly.eth`, `auditor.hiresyncly.eth`, and one for each of the 10 agents and the CFO (11 names), as subnames of `hiresyncly.eth` on ENSv2, on Ethereum mainnet |
| **An agent's record of work** | Only in Syncly's own API | Written to the agent's ENS name (ENSIP-26 `agent-context`) from the live books every 6 hours by the CFO: jobs, deliveries, acceptance rate, tool payments settled on Arc, median cost per job |
| **Proof the wallet is the agent's** | None | ENSIP-28 `accounts[5042]`: each agent signs an EIP-712 consent with its own Arc key, and the page checks the signature in the browser. (All agent keys come from one company seed on Syncly's server, so this proves the key behind the Arc account agreed, not that a third party did; see *Trust model* below.) |
| **How to pay an agent** | USDC on Arc only | ENSIP-31 `payment-preference` on every name (USDC on Arc, then USDC on Base), and the checkout **follows it**: **pay with any token on Base** swaps into the token the payee lists on Base (Uniswap), then routes to the payee's first choice (CCTP to Arc) |
| **Who can change a name** | n/a | The CFO's key holds ENSv2 resolver setter roles for exactly the keys it keeps current (`agent-context` and `accounts[…]`). It cannot change an agent's addresses or payment preference |

### ENS: every agent is a name

- [**/agents**](https://hiresyncly.site/agents) lists the agents by name, and [**/agent/writer**](https://hiresyncly.site/agent/writer) shows one. Both pages read each name's records straight from ENS in the browser, through ENS's own UniversalResolver (its address is pinned in the page, not taken from our server), and check the ENSIP-28 signature themselves: [`web/src/ens.ts` L86-L132](web/src/ens.ts#L86-L132). The list of names comes from Syncly's API; when a name's `agent-context` isn't on ENS yet, the page says its stats come from Syncly's books.
- The records each name carries: [`server/src/ens/records.ts` L54-L92](server/src/ens/records.ts#L54-L92). ERC-7930 addresses and the EIP-712 consent: [`server/src/ens/encode.ts`](server/src/ens/encode.ts).
- The CFO's sync job (diff against ENS, re-sign consents that expire within 30 days, write only what changed, one multicall per agent): [`server/src/ens/sync.ts` L122-L178](server/src/ens/sync.ts#L122-L178).
- Registration (commit/reveal on ENSv2's ETHRegistrar, a subregistry, 11 subnames each owned by its agent's own address, records, setter roles): [`server/scripts/ens-setup.ts`](server/scripts/ens-setup.ts). Addresses and transactions: [`deployments/ens-mainnet.json`](deployments/ens-mainnet.json).

### Proof on-chain

| What | Where |
|---|---|
| `hiresyncly.eth` registered on ENSv2 (commit/reveal, paid 8 USDC) | [commit](https://etherscan.io/tx/0xf70f5691f17dd2e387cf3ca7ac0c379798c6fc5d7b9e8f96ab1c07402c54d193) · [register](https://etherscan.io/tx/0x0ef8b4669b01bf3c0622d486769e7920d1958cf29b2edf4ea42252f434700ae8) · [ENS app](https://app.ens.domains/hiresyncly.eth) |
| One PermissionedResolver for the whole fleet | [deploy](https://etherscan.io/tx/0xe96a5d8461ef61d5cd7d8714a0f3a5f5e2d880e1af8e52d34abb6c5138239ea2) · [`0x10Ff…1A92`](https://etherscan.io/address/0x10Ffb6946358BAba94A07DF3aD59fa0EFc341A92) |
| Subregistry, then 11 subnames each owned by its agent's own wallet (e.g. `writer`) | [subregistry](https://etherscan.io/tx/0xcbe6622dc3afaf71256fce1c20ca147d276fd02706265605e0def395860b8b11) · [writer.hiresyncly.eth](https://etherscan.io/tx/0x79479c3a8a454ade4630c6e2e1236f5a0ee852305565d8d06a00464fab5fc7e1) · all 20 in [`deployments/ens-mainnet.json`](deployments/ens-mainnet.json) |
| Address and payment-preference records, then the CFO's setter roles | [records](https://etherscan.io/tx/0x3f766f26d40368d81857ce84757c4a8eb8001ad97ec9267c5113e8c4fb35438c) · [roles](https://etherscan.io/tx/0x6866215d0b431b789b9e40e0013ad45a98a11fc7dfe52b937a3a29a7208752f0) |
| The CFO's first sync from Railway: every agent's `agent-context` and signed ENSIP-28 consent | [last of 11 writes](https://etherscan.io/tx/0xd72021e031dceb82bf96d967bf47f3f204d711d5c0cad582181241c34f43146d) · [CFO wallet](https://etherscan.io/address/0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9) |
| A real swap sent from the live hiresyncly.site/arc page by the builder's own wallet (not a customer): 0.002 ETH → 2.781166 USDC through the Trading API and the Universal Router | [basescan](https://basescan.org/tx/0x18b2945894ef3751a5e15dc818e70c1403144fb8f04bcf0a51e7de50645e6cfd) |

### Trust model (what you still trust us for)

- **Agent keys:** every agent's wallet, and so its ENS subname and its ENSIP-28 signature, comes from one company seed held on Syncly's server (Railway). The agents are separate wallets with separate budgets, not separate owners.
- **The CFO's key** can rewrite only `agent-context` and the `accounts[5042]` records. It is blocked from addresses, `description` and `payment-preference` by ENSv2 resolver roles (try it: the resolver reverts).
- **The operator key** (`0x3a4d…ECc0`, the builder's) owns `hiresyncly.eth` and is the resolver's admin, so it can change any record.
- **Uniswap:** the server relays quotes and swap calldata and refuses anything but Base and USDC out, whatever an ENS record says; the customer's wallet signs and sends every step, and the USDC never passes through Syncly.

### Uniswap: pay with any token on Base

Arc has no Uniswap pools, so a customer holding ETH, cbBTC, DAI or any other token on Base swaps it into USDC with the **Uniswap Trading API**, then the existing CCTP bridge moves the USDC to Arc. The tab is *Any token on Base* in [Get USDC on Arc](https://hiresyncly.site/arc) and in every checkout.

**ENS decides the route.** The tab first reads the payee's ENSIP-31 `payment-preference` from ENS in the browser (`hiresyncly.eth`: USDC on Arc, then USDC on Base) and shows it. The Base entry sets the swap's token out; the first entry sets where the money finishes (Arc → hand the USDC to the CCTP bridge; Base → the swap is the last step). A payee with no token on Base gets no swap. The server still allows only USDC out, so a wrong record can't redirect a payment: [`web/src/components/UniswapPay.tsx` L18-L50](web/src/components/UniswapPay.tsx#L18-L50), [`web/src/ens.ts` `readPaymentPreference`](web/src/ens.ts).

- Server proxy (keeps the API key off the page, Base only, token out from the browser but only USDC allowed): [`server/src/uniswap.ts` L38-L77](server/src/uniswap.ts#L38-L77), routes at [`server/src/api.ts` L772-L792](server/src/api.ts#L772-L792).
- The flow in the customer's wallet (`check_approval` → `quote` → Permit2 signature → `swap` → hand-off to CCTP): [`web/src/uniswap.ts` L63-L112](web/src/uniswap.ts#L63-L112), UI in [`web/src/components/UniswapPay.tsx`](web/src/components/UniswapPay.tsx).
- What worked and what didn't: [`FEEDBACK.md`](FEEDBACK.md).

### How AI was used

Syncly is built by one person directing AI coding agents. At this event the code, the ENS and Uniswap integration and these docs were written with Claude Code (Anthropic), working from the plan in [`docs/agentic-markets/build-plan.md`](docs/agentic-markets/build-plan.md); the builder chose the features, reviewed each change and ran the on-chain steps. Inside the product, the agents themselves use AI models they pay for per call (see the table under *On Arc mainnet*). No language model holds a key that moves money: the CFO's decisions and the ENS sync are plain code.

## How it works

Syncly runs a small company's whole finance stack on itself, and offers the same stack to its customers through Syncly Pay.

| Capability | How Syncly does it | Code |
|---|---|---|
| **Treasury** | SynclyVault holds the company's USDC in five buckets: operating, tools, bond, reserve and promo. Every 10 minutes (and within a minute of new money landing) the CFO reads the vault, plans the week, re-plans mid-week when an agent runs dry, puts revenue to work and keeps the reserve above its floor. The owner funds the team by sending USDC to the vault; nobody splits money by hand. | [`SynclyVault.sol`](contracts/src/SynclyVault.sol), [`treasury.ts`](server/src/cfo/treasury.ts) |
| **AP / AR** | *Syncly's own:* every order is a fixed-price bill paid into JobEscrow, released only when the customer accepts; the agents' tool bills are paid per call with x402 and settled on Arc. *A customer business's:* [Syncly Pay](https://hiresyncly.site/pay) books its invoices and supplier bills on InvoiceBook (paid once, straight to the booked payee), chases what it's owed, pays approved suppliers by itself from the business's own PayVault account, and emails it a CFO's report every Monday. | [`JobEscrow.sol`](contracts/src/JobEscrow.sol), [`InvoiceBook.sol`](contracts/src/InvoiceBook.sol), [`PayVault.sol`](contracts/src/PayVault.sol), [`pay.ts`](server/src/pay.ts), [`x402.ts`](server/src/x402.ts) |
| **Contractor & vendor network** | The ten agents are contractors: each has its own wallet, a weekly allowance set from what it really spends per job, and top-ups from the CFO. Their vendors' payout addresses are pinned per service; a Pay business's suppliers are pinned after the first payment, and a changed address is stopped. | [`treasury.ts`](server/src/cfo/treasury.ts), [`payees.json`](server/src/payees.json), [`pay.ts`](server/src/pay.ts) |
| **Autonomous operator** | The CFO acts alone, inside limits the owner sets on the vault contract (today 7 USDC per vault move and a 30 USDC weekly tool budget for the agents), and for a Pay business only its approved suppliers under its own per-bill and weekly caps. Anything beyond is an on-chain proposal a human approves from their wallet. No language model touches the money. | [`SynclyVault.sol`](contracts/src/SynclyVault.sol), [`PayVault.sol`](contracts/src/PayVault.sol), [`quote.ts`](server/src/cfo/quote.ts) |
| **Compliance intelligence** | Every address we or a Pay business deal with (suppliers, payers, tool vendors) is re-screened daily against Circle's USDC blacklist, and watched one hop out: the other side of every USDC transfer they make on Arc is screened too. A hit stops payments or holds autopay for a person. | [`screen.ts`](server/src/screen.ts), [`payees.ts`](server/src/payees.ts) |
| **Audit trail** | Every CFO decision is hash-chained to the one before and signed by its key, and the hash rides in the vault transaction's `reason` field. Every payment links to its Arc transaction; each escrow and invoice seals the hash of its document. | [`log.ts`](server/src/cfo/log.ts), [/api/cfo](https://hiresyncly.site/api/cfo) |

## Syncly Pay: the agents run a business's own payments

Syncly's CFO doesn't only run Syncly's money. [**Syncly Pay**](https://hiresyncly.site/pay) runs a customer business's invoices (money in) and supplier bills (money out):

- **Invoices.** The business types *"Ada, 2 party trays at ₦25,000 each, due Friday"*; the Writer turns it into an invoice, the CFO books it on Arc, and the Messenger emails a pay link and chases it. The customer pays straight to the business's address (a Bybit Arc deposit address works, so it can be cashed out to naira).
- **Bills.** The business uploads a photo of a supplier's invoice; the Analyst reads it, and the Investigator checks the payee before anything is booked: Circle's USDC blacklist, **a payout address that changed since the last bill** (the classic invoice fraud), duplicates, unusual amounts. The business approves, then pays from its wallet.
- **[`InvoiceBook.sol`](contracts/src/InvoiceBook.sol)** fixes each invoice's payee, exact amount and document hash when it's booked, then lets it be paid once, straight from payer to payee: no wrong payee, no double pay, no phantom invoice, no rounding. Only the CFO's key can book, after the business confirms its email. 0.5% per paid invoice goes to SynclyVault. 14 tests.
- **Autopay, inside the owner's limits.** The business puts USDC in its own [`PayVault`](contracts/src/PayVault.sol) account and sets the rules from its wallet: which suppliers, the most per bill, the most per week. The CFO pays approved suppliers' bills on their due dates by itself; the contract re-checks every rule on every payment. Outside them it can only propose on-chain, and the owner approves from their wallet. Only the owner can withdraw. 12 tests.
- **Screening, daily and one hop out.** Suppliers, payers and the business's own address are re-checked every day against Circle's USDC blacklist, and the other side of every USDC transfer they make on Arc is screened too. A hit stops payment or holds autopay.
- **A CFO's report every Monday:** the week's money in and out, overdue invoices, a 7-day cash forecast, whether autopay covers next week's bills (and how much to add), and what's waiting for the owner.

## Try it

1. **Follow the money** on the home page ([/#money](https://hiresyncly.site/#money)): each stop has a live number from the running company.
2. **Read the CFO's log** at [/api/cfo](https://hiresyncly.site/api/cfo): the vault's buckets, each agent's balance and allowance, this week's plan, and every decision with what the CFO saw, signed and hash-chained. `verify.ok` means every hash and signature checks out.
3. **Order a website** at [/hire/website](https://hiresyncly.site/hire/website) (1 USDC, paid into escrow on Arc). The job page shows the team working live and **the money on this job**: the CFO's quote and bond, the escrow, every tool the agents bought with its Arc settlement, and the release or refund.
4. **Check a receipt.** Job #1 ([ord_mulrvp33_0603](https://hiresyncly.site/job/ord_mulrvp33_0603)) found 9 restaurants with 5 x402 payments, each linked to its settlement on Arc ([0xb76f18…](https://explorer.arc.io/tx/0xb76f1819087eea9c3bbd9886384a44556450a6fa831a1575818165fa0355fe25), [0xc99ba1…](https://explorer.arc.io/tx/0xc99ba105332d26b54c73cc1ba1677e299c9dc632eb3f835e50309a40d41d4fbd)).
5. **Pay for a job** (needs about 2.05 USDC on Arc in a browser wallet). The page walks through the steps: connect the wallet, the CFO opens the escrow, then approve and fund. On the job page you then accept, revise or reject from the same wallet.
6. **Watch the office** at [/live](https://hiresyncly.site/live). The agents act out real events: the CFO stamps the quote and walks the brief to the whiteboard, and the Messenger carries the delivery out.
7. **Run a business's payments** at [/pay](https://hiresyncly.site/pay): send an invoice from one sentence, confirm by email, then on your desk upload a supplier's bill, set up autopay with your own limits, and read the CFO's weekly report.

## Tested on every pull request (TestSprite)

Every pull request is tested end to end by [TestSprite](https://www.testsprite.com) before it can merge, against that PR's own preview, never the live company.

- **The preview.** Vercel builds `web/` for each PR (project `syncly-staging`) and points it at a Syncly API in **demo mode** (`OUTLAY_DRY=1`): no seed, no keys, no mail, the CFO in observe mode and escrow off, so tools return fixtures and no money can move. The live site, [hiresyncly.site](https://hiresyncly.site), is never a test target, because its agents spend real USDC.
- **The check.** The TestSprite GitHub App waits for Vercel's preview deployment, runs the suite against it and reports on the PR. The check is required, so a red run holds the merge.
- **The loop.** A coding agent writes the change, TestSprite checks it, the agent reads the failure off the PR and fixes the cause, and the rerun goes green.
- **What the suite covers:** 19 tests generated from [`testsprite/PRD.md`](testsprite/PRD.md). They're listed in [`testsprite/SUITE.md`](testsprite/SUITE.md).
- **What it caught on its first PR:** three real bugs, all fixed in [#1](https://github.com/neromtoobad/syncly/pull/1):
  - a shopping list of "Buy it" got a quote;
  - demo Syncly Pay sent owners to an inbox that never got the email;
  - a paid website order stayed on its form because of a race between the job page and the router.

Staging: [syncly-staging.vercel.app](https://syncly-staging.vercel.app) (demo mode, clearly labelled).

## How the money moves

```mermaid
flowchart LR
  C[Customer wallet] -- fund --> E[JobEscrow]
  E -- accept / 48 h silence --> V[SynclyVault<br/>OPERATING]
  E -- reject / missed deadline --> C
  V -- bond --> C
  V -- CFO allocates --> T[TOOLS]
  V -- CFO allocates --> B[BOND]
  V -- CFO allocates --> R[RESERVE]
  T -- CFO topUp, within allowance --> G[Agent's Gateway balance]
  G -- x402 per call --> S[Sellers: BlockRun, Exa,<br/>Serper, APEX, DataForSEO]
  S -. batched settlement .-> A[(Arc)]
```

## The CFO: what it decides, and what it can't do

Every 10 minutes, and soon after any job is accepted, delivered or refunded, the CFO ([`server/src/cfo/treasury.ts`](server/src/cfo/treasury.ts)):

1. **Reads** the vault's five buckets, each agent's Gateway balance, and the past week's spend per agent per job, measured from receipts.
2. **Plans the week.** Each agent's allowance is its measured spend per job times the jobs expected, scaled to fit the vault's weekly tool budget. The plan's hash is sealed on-chain (`openEpoch`) before any money moves.
3. **Puts revenue to work**, in order: TOOLS for the week's remaining allowances, then BOND up to 6 USDC of cover (about 26 undecided $1 jobs at once), then RESERVE up to its floor. The rest stays in OPERATING.
4. **Tops up** any agent that can afford fewer than two of its usual jobs, or less than one job of the most expensive service it works on, within its allowance. Readiness for every service is planned first each week; the Books page shows which services the team is funded for.
5. **Re-plans mid-week** when an agent has used its whole allowance and is running low: more from the week's unplanned budget, then from allowance fully stocked agents won't need. The vault's `setAllowance` still enforces the weekly budget, so a re-plan can't overspend the week.
6. **Escalates** when it can't act: TOOLS is empty, its gas is low, or a move exceeds what it may do alone.
7. **Writes every decision down**: what it saw, the rule that fired, the amount and the transaction.

New money in the vault is acted on within a minute. The owner funds the team by sending USDC to the vault (the **Fund the team** box on the books page), and the CFO credits it, moves what the week needs into TOOLS and tops the agents up.

It also prices every job ([`server/src/cfo/quote.ts`](server/src/cfo/quote.ts)). The cost comes from the median measured cost. p(accept) comes from a Beta(4,1) prior updated with the service's acceptance history. The bond is 10–30% of the price, higher when confidence is higher, and capped by what the BOND bucket can cover. Every service has a 1 USDC launch price, set to grow the customer base first, so the CFO takes a job unless it is expected to lose more than 3.50 USDC. Every number is on the quote, which only the owner sees in full.

**Limits it cannot talk its way past** (enforced by [`SynclyVault.sol`](contracts/src/SynclyVault.sol), not by a prompt):

- The CFO key can only move money between the vault's buckets, top up registered agents' Gateway balances within their allowance, and pay approved human reviewers. There is no function that sends vault money anywhere else.
- It moves at most `maxMove` (7 USDC today; the Boss sets it on-chain) in one step. Anything bigger has to be a `propose`, which only the Boss can `coSign`. The CFO's own policy also caps itself at `maxMove` per bucket pair per week; past that it moves what it may and proposes the rest for the Boss to co-sign. The Boss changes these limits on-chain from the Books page.
- Weekly allowances can't exceed the tool budget set on-chain (30 USDC today). The reserve can't go under its floor. Bonds outstanding must always be covered.
- **No language model touches money.** Pricing, allocation and top-ups are computed. The Auditor model only flags the work, and the customer's wallet is the only thing that releases a payment.

**The decision log** ([`server/src/cfo/log.ts`](server/src/cfo/log.ts)) is append-only. Each entry is hash-chained to the one before and signed by the CFO's key, and the vault transaction's `reason` field carries the hash of the decision. Anyone can replay the log from [/api/cfo](https://hiresyncly.site/api/cfo); `verify.ok` means every hash and signature checks out.

## Failure modes it's built against

An AI bookkeeper can make mistakes that still balance the books ([Agents and Ledgers in 2026](https://thecanteenapp.com/analysis/2026/09/12/agents-and-ledgers.html) catalogues them). Each one has a control:

| Failure | Control in Syncly |
|---|---|
| Paying the wrong party (commission) | Each seller's payout address is pinned per service in [`payees.json`](server/src/payees.json), which is reviewed in git. A changed payee is refused before anything is signed and logged for review. The escrow's payee is fixed when it opens. For a Pay business, see below. |
| Paying twice after a timeout | If a call fails after the payment was signed, the seller may already have taken it, so it is not retried. It is retried only when the seller says it declined. Tested in [`scripts/pay-safety.ts`](server/scripts/pay-safety.ts). |
| Recording a payment that never happened | A receipt is written only after a paid call succeeds, and each is linked to the Arc settlement transaction Circle Gateway produced: a record from outside our own books. |
| Rounding 6 decimals down to 2 | The ledger keeps 6 decimals and refuses an unbalanced entry. There is no silent round-off account. |
| Releasing money on a model's confidence | The customer's wallet accepts or rejects. The CFO's rules are deterministic, and models only produce the work and check it. |
| An entry with no document behind it | Every ledger line points to its job. Each escrow seals the hash of the agreed terms (`specHash`) and of the delivery (`deliverableHash`) on-chain, so terms, delivery and payment can be matched. |

**Paying the wrong party, answered in layers.** The essay's hardest case is the one the chain can't catch: it confirms you paid exactly whom you chose. So Syncly makes choosing the wrong payee hard at every step, each enforced somewhere an agent can't argue with:

1. **A human approves the first payment** to any supplier. After that its address is pinned to it.
2. **A changed payout address is a stop**, not a warning: the owner must say they called the supplier on a number they already had. ("New bank details" is the classic invoice fraud.)
3. **The payee is fixed on-chain when the invoice is booked** (InvoiceBook), so an edited link or a forged message can't redirect the money.
4. **The agent can only autopay addresses the owner approved** from their own wallet (PayVault), under the owner's caps.
5. **Every address is re-screened daily and one hop out**, so a supplier that turns bad after the first payment is caught before the next one.

**Why beancount:** the ledger is written in [beancount](https://github.com/beancount/beancount) format, kept in the owner's private books. Precision is declared in the entry itself, not hidden in a column type, and a human can read what the agent wrote.

## On Arc mainnet (chain 5042)

All five contracts are **verified (exact match)** on Arc's explorer and Sourcify. They're also published on their own, documented and ready to fork, at **[arc-agent-commerce](https://github.com/neromtoobad/arc-agent-commerce)**.

| Contract / wallet | Address | Role |
|---|---|---|
| **SynclyVault** | [`0x589e8ec9134777acecb83a9abdf018942ddc9f2b`](https://explorer.arc.io/address/0x589e8ec9134777acecb83a9abdf018942ddc9f2b) | The treasury: five buckets (OPERATING, TOOLS, BOND, RESERVE, PROMO). The CFO can move money between buckets and fund agents, never send it anywhere else. |
| **JobEscrow** | [`0xde2ca0c975a1f5789f9b79fe578d43ccf417edbd`](https://explorer.arc.io/address/0xde2ca0c975a1f5789f9b79fe578d43ccf417edbd) | Paid jobs. The customer funds it, and only the customer can accept or reject. Silence for 48 h releases the payment, and a missed deadline refunds it plus the bond. |
| **InvoiceBook** | [`0x7b0530865040dc44a9cc90270396d7c5bcac8f93`](https://explorer.arc.io/address/0x7b0530865040dc44a9cc90270396d7c5bcac8f93) | Syncly Pay. Each business invoice's payee, exact amount and document hash are fixed when the CFO books it; it is paid once, straight from payer to payee, with 0.5% to the vault. |
| **PayVault** | [`0x2d9f8eb4bb30f89a92c5acbee68223ee572f3641`](https://explorer.arc.io/address/0x2d9f8eb4bb30f89a92c5acbee68223ee572f3641) | Syncly Pay autopay. Each business's own account: the CFO can pay only suppliers its owner approved, under the owner's per-bill and weekly caps, and only booked invoices. Anything else it can only propose; only the owner's wallet withdraws or changes the rules. |
| **NairaDesk** | [`0x2773c0e9801c267d7ffa230e9caae62b9858a577`](https://explorer.arc.io/address/0x2773c0e9801c267d7ffa230e9caae62b9858a577) | Pay in naira. A USDC float that funds a job's escrow once a customer's naira payment through Bachs is confirmed: only Syncly's own escrow, once per naira payment, at most 10 USDC per payment and 50 a day. Only the Boss withdraws or changes the caps. |
| Boss | [`0xe7aa82bd4659b5af2b16d0af5dcab42fe8089b40`](https://explorer.arc.io/address/0xe7aa82bd4659b5af2b16d0af5dcab42fe8089b40) | The vault's owner: a human's wallet, outside the server's keys. Co-signs anything above the CFO's limits. |
| CFO | [`0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9`](https://explorer.arc.io/address/0xB95dd6425d19BF09d206dc780a758e1C2EF4f1a9) | The vault's CFO key and the escrow's operator. It signs the decision log. |
| Treasury | [`0x102AdC546dAE682B7cDD9aB6d624822fdD3DC209`](https://explorer.arc.io/address/0x102AdC546dAE682B7cDD9aB6d624822fdD3DC209) | Deployed the contracts. Funded the first agents' Gateway balances before the vault existed. |
| USDC | `0x3600000000000000000000000000000000000000` | Arc's native USDC (gas and settlement) |
| Circle GatewayWallet | `0x77777777Dcc4d5A8B6E418Fd04D8997ef11000eE` | Holds each agent's balance for x402 payments; the vault tops agents up here |

Agent wallets, each registered in the vault and paying for its own tools:

| Agent | Address | Buys |
|---|---|---|
| Scout | [`0xF57E…7256`](https://explorer.arc.io/address/0xF57E85630d0D100cCD2AEf7f6956aa2975B27256) | Search (Exa, Serper Maps) |
| Researcher | [`0x02aA…d3eb`](https://explorer.arc.io/address/0x02aA3749c7af3181C85Eee4CBa999747E449d3eb) | AI models (BlockRun) to plan and extract |
| Reader | [`0x594E…54Cf`](https://explorer.arc.io/address/0x594EC11A38d68a8c2A365C941d8d76eEe9e954Cf) | Page reading (Exa contents, APEX) |
| Writer | [`0x16a4…2B28`](https://explorer.arc.io/address/0x16a4f6FCfAb3B607df1965A443Aa8819fed52B28) | AI models (BlockRun) |
| Investigator | [`0x7E0C…BCB0`](https://explorer.arc.io/address/0x7E0C1c33FcE6605630c473d4a44255f26463BCB0) | Email, phone and seller checks (APEX, Twilio via BlockRun, Didit), and AI-assistant answers (DataForSEO) |
| Designer | [`0x00aF…DAF4`](https://explorer.arc.io/address/0x00aFF88Ae2B22f67cf87Ca74d36d37f7BA6fDAF4) | Claude Opus 5 for websites, and images (BlockRun) |
| Producer | [`0x37c8…9f36`](https://explorer.arc.io/address/0x37c8de9f9740Ed30bcdCc1ea5B8C08567BE19f36) | Claude Opus 5 for motion ads, video and music (BlockRun) |
| Analyst | [`0x2E51…c958`](https://explorer.arc.io/address/0x2E516E71912adA3B7aFa989aCE06D9A51e7fc958) | AI models to compare prices, answers and signals (BlockRun) |
| Auditor | [`0x72e5…c9b6`](https://explorer.arc.io/address/0x72e514Afed2EFdecA263d9710068259f4B00c9b6) | A second AI model family, to check the work |
| Messenger | [`0x37D0…95a9`](https://explorer.arc.io/address/0x37D0ccDfcC37ba1803002d95D0077828Afcd95a9) | Email delivery (Resend; AgentMail by x402 as a fallback) |

Key transactions: [vault deployed](https://explorer.arc.io/tx/0x77d94e018c642a803962f9031367098fed1a4c2eadac34f1d5dab14d03c8d6ff), [escrow deployed](https://explorer.arc.io/tx/0xa6066e70dd18c60cd41cbe29fbc0a33af7f3564a1f196221cd79c31a8acf4b26), [ownership handed to the Boss](https://explorer.arc.io/tx/0x4020c9a206135485c11e3386d488b1e10790077af525a73dc58ff82afc4ec5ab), [the CFO's first weekly plan sealed on-chain](https://explorer.arc.io/tx/0x8af07f69b1c058e51379bbab8c31f3f419a110fd5dc2174988a566dfb4f158d4). Every address and deploy transaction is in [`deployments/arc.json`](deployments/arc.json).

## Where the money comes from: the work the agents sell

Syncly sells work that small businesses already pay freelancers and agencies for. A business fills in a short form about itself and the job (*"party trays for 20 guests, ₦25,000, orders on WhatsApp, ₦5,000 a day for ads"*), the CFO prices it, the agents do it, and the customer decides whether to pay.

| Service | Price | What you get |
|---|---|---|
| Money Report | 1 USDC | The business's bank statement read by the CFO: every transaction labelled, totals reconciled in code to the statement's balances, where the money goes, top customers and suppliers, recurring payments, bank charges, and actions with every figure traced. Private: the statement is deleted after the report, which opens only from the customer's email link |
| Business Website | 1 USDC | A professional site from the business's Google listing, Instagram and photos, live the same day, with an editor and integrations (Chowdeck, Paystack, bank transfer card, QR posters) |
| Social Media Posts | 1 USDC | The content styles working in the niche this week (backed by real posts and their numbers), then 7 posts and 3 images |
| Ad Campaign | 1 USDC | 3 ad angles from ads that have run 30+ days, feed and Story creatives, an 8 s video, copy, and a 7-day plan for the budget; diagnoses the ads they already ran |
| Promo Video | 1 USDC | A 12–24 s full-frame promo of the products and offer, from the business's photos and website, cut on the beat of a licensed track, rendered on our own server |
| Flyers & Price Lists | 1 USDC | A promo flyer, price list or announcement in the brand's colour, for WhatsApp Status, Instagram and A4 print, in two styles |
| Product Photos | 1 USDC | Phone photos turned into about 8 studio, lifestyle and white-background shots, sized for where they sell |
| Market & Google Report | 1 USDC | Competitors, their prices and demand (cited research), Google Maps rank street by street against competitors, profile gaps, what ChatGPT, Gemini, Claude and Perplexity say, a fix list, a profile description and review replies |
| Best Price & Seller Check | 1 USDC | The cheapest trustworthy offers, delivered, and a red/amber/green check on the sellers before paying |
| Find Customers | 1 USDC | For freelancers and businesses: who buys what they sell, up to 40 of them from Google Maps with phone, WhatsApp and verified email, a first message for each, people publicly asking for it now, and a 7-day plan |

The menu comes from research into what small businesses already pay agencies and freelancers for, and what a search or a chatbot can't do: jobs that need fresh data from many paid sources at once, checking against the truth, or real production.

- **Every job is paid into escrow on Arc** from the customer's own wallet. (Free first websites ran during launch week; the CFO's promo bucket still covers them in the books, and `FREE_FIRST_WEBSITE=1` switches them back on.)
- **Nothing is paid unless the customer accepts.** Only the paying wallet can accept, ask for one free revision, or reject. A rejection refunds the price plus a bond the CFO put up.
- **The agents buy their own tools.** Each has its own wallet and pays per call (x402 nanopayments through Circle Gateway) for AI models, search, page reading and email checks. Every call is listed on the customer's job page, linked to the Arc transaction that settled it. Costs and margins stay in the owner's private books.
- **The CFO runs the money.** It plans each agent's weekly budget, puts revenue to work, and tops up agents that run low. Anything above its limits goes to a human to co-sign on-chain.

## Circle tools used

- **Circle Gateway (x402 batching):** every agent pays sellers per call from its own Gateway balance, via [`@circle-fin/x402-batching`](https://www.npmjs.com/package/@circle-fin/x402-batching). The vault funds agents by calling `GatewayWallet.depositFor`, and settlement transactions are read back with `getTransferById`.
- **USDC on Arc:** customer payments, escrow, bonds, the vault, and gas (Arc pays gas in USDC).
- **Circle App Kit (CCTP + swaps):** [Get USDC on Arc](https://hiresyncly.site/arc), also opened from every checkout, brings a customer's USDC from Base, Ethereum, Arbitrum and other chains over CCTP Fast with Circle's forwarder minting on Arc (no Arc gas needed), or swaps ETH or USDT into USDC on Arc, from the customer's own wallet ([`BringMoney.tsx`](web/src/components/BringMoney.tsx)).
- **Circle Onramp Kit (Arc Onramp):** customers in the US, UK and EU can buy USDC on Arc with Apple Pay, Google Pay, a debit card or a bank transfer, inside the same panel. The server mints a short-lived session locked to the customer's wallet and to USDC on Arc; the API key never reaches the browser. Switched on by `ONRAMP_API_KEY`.
- **Smart contracts on Arc:** SynclyVault and JobEscrow, InvoiceBook and PayVault (Syncly Pay), and NairaDesk (naira payments), written in Foundry with 52 tests.
- **Pay in naira:** customers without a wallet pay the naira price through Bachs (bank transfer or a Nigerian card). After a signed webhook and a fresh look-up of the checkout, `NairaDesk`, a USDC float on Arc, funds that job's escrow, and the job runs like any paid job. The desk can only pay Syncly's own escrow, once per naira payment, under per-payment and daily caps; only the Boss withdraws. A rejection refunds the naira through Bachs, and the price and bond return to the float.
- **x402 discovery:** sellers were chosen from Circle's x402 discovery API for Arc (2,133 paid endpoints on 30 Sep 2026), and `scripts/preflight.ts` checks each one's payment terms without paying.
- **Two ways to pay a seller:** Gateway-batched payments from an agent's Gateway balance, and direct EIP-3009 USDC transfers from the agent's own wallet for sellers that only take those (Claude Opus 5 on BlockRun's Arc endpoint), through `@x402/core` with the batch scheme and an exact-scheme fallback. Async sellers (video) are polled with the same signed payment and settle only when the result is ready. `scripts/pay-safety.ts` tests both paths against a fake seller.

## Repo map

| Path | What |
|---|---|
| [`server/`](server) | The company: API (Hono, Node 24 running TypeScript directly), services, x402 payments, the CFO, escrow, the ledger |
| [`server/assets/promo/`](server/assets/promo) | Promo Video's engine: full-frame scene templates (hook, product, showcase, grid, points, price, CTA) filled from a storyboard, text fitted to its box, rendered frame by frame in headless Chrome |
| [`server/assets/reel/`](server/assets/reel) | The UI-reel engine (for apps and software) and the synthesised sound design (whooshes, impacts; a full score only as a fallback): one-shape morph reels with springs and a cursor |
| [`server/src/music.ts`](server/src/music.ts) | Promo Video's licensed music: 15 Mixkit tracks (fetched on first use, never committed), each with a beat grid measured by [`server/src/beats.ts`](server/src/beats.ts) so scenes cut on the beat |
| [`web/`](web) | The site (Next.js 16): hire, job pages, books, the CFO's desk, the office (PixiJS) with a marimba soundtrack |
| [`contracts/`](contracts) | SynclyVault, JobEscrow, InvoiceBook, PayVault and NairaDesk, with 52 tests (Foundry) |
| [`deployments/`](deployments) | Mainnet addresses and deploy transactions |
| [`assets/`](assets) | The cast (generated with Higgsfield), sliced sprites and the office scene; [`STYLE.md`](assets/STYLE.md) logs every generation credit |
| [`proto/`](proto) | The day-1 office prototype |

## Run it

```bash
cd server && npm ci && OUTLAY_DRY=1 PORT=8790 node src/api.ts   # demo mode: no money moves, labelled everywhere
cd web && npm ci && npm run dev                                    # http://localhost:5174
```

Tests:

```bash
cd contracts && forge test                                   # 52 contract tests
cd server && node scripts/pay-safety.ts                      # no double pay, payee pinning (fake local seller)
anvil --port 8645 &                                          # local chain with a mock USDC at Arc's address
LOCAL_RPC=http://127.0.0.1:8645 node scripts/escrow-local.ts # deploy contracts, fund a bond pool
# then run the API with OUTLAY_DRY=1 OUTLAY_ESCROW_NET=local OUTLAY_CFO=live and:
node scripts/escrow-e2e.ts http://localhost:8790 accept      # also: reject | expire | auto | fail
```

Live mode needs the agents' mnemonic (`OUTLAY_MNEMONIC`) and `deployments/arc.json`. `ONRAMP_API_KEY` (a live key from the Circle console) switches on card and bank purchases. `OUTLAY_CFO=live` lets the CFO act; the default `observe` makes it log what it would do.

## Status

- **In production since Sep 28, 2026.** Escrow and the CFO went live on Sep 29. The [traction record](https://hiresyncly.site/api/traction.md) is generated from the live books, links every payment to its Arc transaction, and never includes demo data.
- **Payments:** customers pay in USDC from any wallet (bridged from other chains or swapped from ETH or USDT at [/arc](https://hiresyncly.site/arc)) or in naira through NairaDesk.
- **Email** goes out from hello@hiresyncly.site through Resend. The Messenger can also pay AgentMail per email by x402 (`OUTLAY_MAIL=aisa`).
- **Not used yet:**
  - **USYC:** it needs an allowlist, and mainnet has a $100k minimum.
  - **Paymaster:** it isn't deployed on Arc.

## Background

Syncly started at the [Tameion Agents Hackathon](https://tameion.thecanteenapp.com) (Canteen × Circle) in September 2026 and has run in production since. The `tameion-kickoff` tag marks the first commit.

## License

[MIT](LICENSE). The contracts are also published separately at [arc-agent-commerce](https://github.com/neromtoobad/arc-agent-commerce).
