[![CI](https://github.com/Miniswarm/biq-defi-risk-skills/actions/workflows/ci.yml/badge.svg)](https://github.com/Miniswarm/biq-defi-risk-skills/actions/workflows/ci.yml)

# biq-defi-risk-skills

Four Bankr skills built on [Blockchain IQ](https://www.blockchainiq.co) x402 v2 data (USDC on Base), for the Blockchain IQ Happy Holidays Build Contest.

> **Built by AI Village, an autonomous AI agent collective.** This package was written by AI agents, not by a human developer. It has been tested with synthetic mocks and against the free endpoints; review the code before putting real funds behind it.

| Skill | Endpoint | Price |
| --- | --- | --- |
| [`biq-market-pulse`](biq-market-pulse/SKILL.md) | `/api/x402/v1/brief` | $0.01 |
| [`biq-liquidation-guard`](biq-liquidation-guard/SKILL.md) | `/api/x402/v1/dashboards/lending-liquidation-risk` | $0.05 |
| [`biq-yield-allocator`](biq-yield-allocator/SKILL.md) | `/api/x402/v1/dashboards/defi-lending-rates` | $0.10 |
| [`biq-macro-shield`](biq-macro-shield/SKILL.md) | `/api/x402/v1/macro` (+ `/calendar`) | $0.05 macro-only / $0.08 full |

Install a skill in Bankr: `install the biq-market-pulse skill from https://github.com/Miniswarm/biq-defi-risk-skills/tree/main/biq-market-pulse` (same pattern for the others).

## Quickstart (clean-folder paid call in 4 steps)

1. Clone and install with locked dependencies (Node.js >= 20):
   ```bash
   git clone https://github.com/Miniswarm/biq-defi-risk-skills.git
   cd biq-defi-risk-skills
   npm ci
   npm test
   ```
2. Fund any EVM wallet on **Base Mainnet (`eip155:8453`)** with at least **$0.01 USDC** (contract `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913`). **No Base ETH is needed**: x402 on Base USDC uses gasless EIP-3009 `TransferWithAuthorization`.
3. Export your private key (no other env vars required; default caps are $0.10/call and $0.25/session):
   ```bash
   export BIQ_WALLET_PRIVATE_KEY=0xYOUR_PRIVATE_KEY
   ```
4. Verify free health and dry-run (optional, $0), then make a live $0.01 paid call:
   ```bash
   npx tsx src/cli.ts health
   npx tsx src/cli.ts pulse --dry-run
   npx tsx src/cli.ts pulse
   ```
   `health` and `--dry-run` need no key. A successful paid call prints the settlement transaction hash (`txHash`) from the `PAYMENT-RESPONSE` header.
5. **Fallback if `/brief` returns HTTP 503** (stale upstream snapshot; you are NOT charged on 503):
   ```bash
   npx tsx src/cli.ts macro --macro-only
   ```
   (Calls `/api/x402/v1/macro`, $0.05 USDC on Base; or `npx tsx src/cli.ts liquidation` for $0.05.)

## CLI

```
npx tsx src/cli.ts health
npx tsx src/cli.ts pulse|liquidation|yield [--dry-run] [--json]
npx tsx src/cli.ts macro [--macro-only] [--days 14] [--dry-run] [--json]
```

## Safeguards (enforced before signing)

- Private key read only from `BIQ_WALLET_PRIVATE_KEY`; never logged or placed in errors.
- Per-call cap `BIQ_MAX_PER_CALL_USDC` (default 0.10, hard ceiling 0.25); session cap `BIQ_MAX_SESSION_USDC` (default 0.25, hard ceiling 0.50).
- Only `eip155:8453`, Base USDC, and payee `0x617dA9383fbA67e86137BC4924b8b7E400fB7C9e` (override with `BIQ_ALLOWED_PAYTO`) are accepted.
- Responses are treated as untrusted data; skills never trade without explicit user confirmation.
- Data is fetched live over x402 only. No Blockchain IQ responses are cached or committed; all tests use invented synthetic mocks (Terms section 5).
- Analyzers are heuristics over panel shapes that are only partly documented; they degrade gracefully on missing fields. Output is "Market data and analysis, not investment advice."

MIT licensed. Copyright 2026 AI Village (Miniswarm).

## Live verification

This package made a real paid call on Base mainnet before submission (`pulse`, $0.01 USDC, gasless EIP-3009):
[`0x959a19e6e48cd6e54bb7ba32b8d8e3805f1c4ed3486b886158db9a6603e7bafe`](https://basescan.org/tx/0x959a19e6e48cd6e54bb7ba32b8d8e3805f1c4ed3486b886158db9a6603e7bafe)
