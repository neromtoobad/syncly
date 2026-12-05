# Uniswap API: builder feedback

Written while adding "pay with any token on Base" to Syncly at ETHGlobal Agentic Markets (Dec 2026). The integration is in [`server/src/uniswap.ts`](server/src/uniswap.ts) (a proxy that keeps the key on the server and sends `X-Agent-Info`) and [`web/src/uniswap.ts`](web/src/uniswap.ts) (the customer's wallet runs `check_approval` → `quote` → Permit2 signature → `swap`). The code was written by an AI coding agent working from the docs, so some of this is about how well the docs work for agents.

## What worked well

- **The docs are agent-readable.** `developers.uniswap.org/llms.txt` lists every page, and each page is served as plain markdown at `<page>.md`. Our agent fetched the integration guide, the Permit2 page and the code examples with `curl` and built from them directly. Please keep both.
- **Validation runs before the key check.** Before we had a key, a bad body came back as `RequestValidationError` naming the exact field (`"token" is required`, `"protocols[0]" must be one of [V2, V3, V4, UNISWAPX_LATEST, …]`), and a valid body came back as `Unauthorized`. That let us check every request shape before the key existed.
- **The Permit2 section is precise.** The "correct / wrong" examples for sending `signature` and `permitData` together (or omitting both) answered the question we would otherwise have guessed at.
- **`X-Agent-Info` is easy to adopt.** One header, clear rules, and `x-agent-info-status: malformed` comes back even on an error response (we saw it on a 400), so we confirmed ours parsed before we had a key.
- **`check_approval` returns the transaction itself** (or `null`), so the client never needs the Permit2 address or allowance maths.

## What was hard

- **`permitData` has no `primaryType`.** viem's `signTypedData` requires one, so we pick the first key of `types` that isn't `EIP712Domain`. The docs warn that some libraries need extra fields; returning `primaryType` next to `domain`, `types` and `values` would remove the guess for everyone.
- **Several flows behind one `/quote`.** The next call depends on `routing` (`/swap`, `/order`, or `/plan` for `CHAINED`). For a checkout that only wants "a transaction to send", we restrict `protocols` to `V2`, `V3`, `V4` and refuse any other routing. A one-line "if you only want a transaction, do this" in the quickstart would save a read of the routing page.
- **A key is needed even for a quote.** A keyless, low-rate quote endpoint would make the first minutes at a hackathon faster; we wrote the whole flow before we could see a real quote.
- **CORS is allow-listed**, so a browser page can't call the API (or read `x-agent-info-status`) directly. That's the right call for keys, but a sentence near the top of the integration guide saying "call it from your server" would help people who start in the browser.

## What we'd like next

- **Arc.** Syncly settles in USDC on Arc (chain 5042), where the API doesn't route today. The customer swaps on Base, then bridges with CCTP in a second step. A route that ends in USDC on Arc (through the chained-actions flow) would make "pay with any token" one confirmation.
- **A checkout recipe.** We know the USDC a job costs; a recommended pattern for "price this amount of USDC in the user's token, with slippage" (`EXACT_OUTPUT` with a buffer?) would help payment use cases.
