# House — Family Reserve

A private bankroll operating system for one crypto-owning family. Semi-automatic by design — observation and policy run continuously, execution is staged. The AI is a later service that proposes intents the policy engine must accept. It never sits on the keys.

## Overview

House answers four questions every day: what is held, what it is worth, whether the current mix still matches the chosen strategy, and what action is allowed next.

### Operating Modes (the ladder)

Every trust has exactly one mode. Moving up requires a fresh confirmation and a tighter permission grant. Moving down is always immediate.

| Mode | What runs | Who signs |
|------|-----------|-----------|
| **Observe** | Balances, prices, PnL, drift vs target | Nobody — read-only keys |
| **Advise** | Policy engine writes proposed book + reason | User executes outside the app |
| **Confirm** | Same proposals, packaged as a batch | User approves each batch |
| **Rules** | Deterministic rebalance when drift/schedule fires | Pre-authorised session key |
| **House** | AI proposes; policy still gates; execution uses same grants | Same as Rules; AI cannot widen the grant |

House mode is **not a second product** — it is Rules mode with the proposal source swapped from a ruleset to the AI. If the AI is down, the account falls back to Rules or Confirm.

### Safety Protocol (the policy gate)

The policy engine is the **only** component allowed to emit an executable intent. It runs 8 checks in order:

1. **kill-switch** — if active, immediately reject
2. **universe** — asset must be in the mandate
3. **ethics** — hard excludes (sanctioned, mixers, unverified contracts)
4. **leverage** — total exposure within cap (1.0x default)
5. **concentration** — single-asset + venue concentration within caps
6. **drawdown** — if drawdown > cap, only transfer-to-stables allowed
7. **daily-turnover** — running turnover within daily cap
8. **venue-health** — venue must be healthy

The signer is **isolated** — the AI service has no IAM path to it. Model output is never executed as text; only the **intent schema** is executable:

```
{ asset, side, venue, notional, maxSlippage, expiry, reasonCode }
```

## Tech Stack

- **Framework**: Next.js 16 with App Router (TypeScript 5)
- **Styling**: Tailwind CSS 4 + shadcn/ui (New York style)
- **Database**: Prisma ORM with SQLite (portable to Postgres)
- **Auth**: NextAuth.js v4 (Credentials provider, JWT sessions)
- **Market Data**: CoinGecko, exchange tickers (CCXT) and the Flare FTSO oracle — read off the chain and through Flare's MCP server — with a 60s cache and a flagged reference-price fallback
- **Charts**: Recharts + Framer Motion
- **Runtime**: Bun

## Features

### Authentication & Multi-Tenancy
- Email + password authentication via NextAuth.js
- Each user is a trustee of their own trust (isolated data)
- Bcrypt password hashing
- Session-protected API routes (401 if unauthenticated)

### Onboarding (6-page full-screen flow)
1. **Trust details** — name, type (Family Fund / Personal / Investment Club), book currency, description
2. **Trustee information** — full name, email, phone, address
3. **Beneficiaries** — name, email, relationship, reporting level (Full / Summary)
4. **Wallet structure** — choose one of the structures House has ready, then enter the public address of every wallet it needs (see [Wallet structures](./docs/wallet-structures.md))
5. **Assets & DeFi positions** — asset, quantity, entry price (non-stables only), venue, DeFi metadata (protocol, position type, APY, lock-end, contract address)
6. **Review & confirm** — summary + pie-chart preview + confirmation

After onboarding: full-screen golden checkmark success animation → lands on Portfolio.

### Portfolio Dashboard
- **3-level multi-level pie chart** (sunburst):
  - Inner ring: 4 risk sleeves (Stable / Conservative / Balanced / Aggressive)
  - Middle ring: individual assets (each with its own brand colour — 18+ colours)
  - Outer ring: venue breakdown (where each asset is custodied)
- **Radial in-slice labels** — text inside each slice, top pointing outward from centre
- **Info cards** around the pie with bent lead-lines (Z-shape connectors)
- **Hover-expand** cards (thumbnail → full detail with framer-motion)
- **Live NAV** from several price sources (CoinGecko, exchanges, Flare's FTSO oracle); 60s cache, reference fallback
- **Positions table** with entry price + P&L per position
- **KPI strip** — dry powder %, NAV, positions count, AI role

### Advisory Dashboard
- **Regime detection** (Bull / Bear / Ranging / Transitional) with signal evidence
- **Dry powder discipline** — 30% floor, 20% critical, 35% target
- **Sleeve allocation** with drift vs regime-posture target
- **Allocation advice** per asset (add / reduce / hold / exit)
- **Opportunities** and **Warnings** (separated — warnings are things to reject)

### Trustee Tab (AI Control Room)
- **AI operator panel** — "Call upon AI to operate" switch (House mode activation)
- **Mandate countdown** — time-boxed (7 days default), reversible
- **Safety protocol reference** — 8 policy-gate checks + intent schema + mode ladder
- **Kill switch** status display

### Mandate Editor
- Risk budget sliders (max single-asset weight, dry powder floor, venue concentration, drawdown cap, leverage cap)
- Universe editor (add/remove allowed assets)
- Ethics screen editor (hard excludes, soft preferences, toggles)
- Immutable version history (every change creates a new version)

### Wallets tab (Settings)
- The trust's wallet structure drawn with the public address of every wallet: whose keys each wallet is, and whether House may ever act on it
- Choose a structure for a trust that has none, or edit the addresses — the same cards and fields as onboarding page 4
- Public addresses only. House never holds a key, and nothing reads a chain yet — see [Wallet structures](./docs/wallet-structures.md)

### History
- **NAV history chart** (area chart with emerald gradient)
- **Decision log** — audit trail of accepted/rejected intents with verdict chips
- **Entry/Exit price** column in decision log
- **CSV export** of decision log
- **Take snapshot** button (manual NAV snapshot)

### Flare data (MCP)
House reads [Flare's MCP server](https://dev.flare.network/network/guides/flare-mcp-server), a read-only data server that Flare hosts at `https://mcp.flare.network/mcp`. No key is needed.

- **Prices.** It is a second route to the FTSO oracle, next to the direct chain read. The chain read sets the price when it has one; the MCP reading fills in for assets it does not cover, and the two cross-check each other. A gap between them lowers the price's confidence, like any disagreement between sources.
- **Status.** `GET /api/flare/status` (signed-in users only) says whether the server answers, how the Flare chain is doing, and what the last error was.
- **Failure is contained.** Calls time out (8 s), are cached (prices for 60 s) and are shared when they arrive together. After three failures in a row the client pauses for two minutes; a rate limit pauses it for as long as the server asks. The portfolio then prices from the other sources.
- **Read-only.** Nothing in House signs or sends through it. The server can also build unsigned transactions and read rewards, delegation and FAssets. House does not use those yet.

Configuration is optional — see `FLARE_MCP_URL`, `FLARE_MCP_NETWORK` and `FLARE_MCP_TIMEOUT_MS` in `.env.example`. To run the server yourself:

```bash
git clone https://github.com/flare-foundation/flare-network-mcp && cd flare-network-mcp
docker build -t flare-mcp .
docker run -d -p 8080:3000 flare-mcp     # its default port 3000 is House's
# then set FLARE_MCP_URL=http://127.0.0.1:8080/mcp
```

## Getting Started

### Prerequisites
- [Bun](https://bun.sh/) runtime (recommended) **or** Node.js 18+ with npm
- Works on Windows, macOS, and Linux

### Installation (Windows / macOS / Linux)

The fastest way to get running — the setup script handles `.env`, database,
seeding, and starts the dev server in one command:

```bash
# Clone the repo
git clone <your-repo-url>
cd house

# One-command setup + dev server (cross-platform)
bun run dev:setup
```

`bun run dev:setup` runs `.zscripts/dev.mjs` which:
1. Generates `NEXTAUTH_SECRET` (stable across runs)
2. Writes `.env` with a cross-platform relative `DATABASE_URL`
3. Installs dependencies (`bun install` or `npm install`)
4. Runs `prisma generate` + `prisma db push`
5. Seeds demo data if the DB is empty
6. Starts the dev server with `--webpack` (Turbopack OOM-kills on this large app)

#### Manual setup (alternative)

```bash
# Install dependencies
bun install          # or: npm install

# Set up environment
cp .env.example .env
# Edit .env — set NEXTAUTH_SECRET to a random 32-byte base64 string
#   (on Windows: node -e "console.log(require('crypto').randomBytes(32).toString('base64'))")

# Push database schema
bun run db:push      # or: npx prisma db push --accept-data-loss

# Seed demo data (creates demo user + trust + positions + mandate + decisions + snapshots)
bun prisma/seed.ts   # or: npx tsx prisma/seed.ts
```

### Running

```bash
# Start dev server (cross-platform — no Unix pipes)
bun run dev          # or: npm run dev
```

> **Windows note**: `bun run dev` runs `next dev -p 3000` (no `tee` pipe —
> that was Unix-only). If you want the webpack variant (more memory-stable
> on large apps), use `bun run dev:webpack`.

Open `http://localhost:3000` in your browser.

### Demo Credentials

- **Email**: `trustee@house.local`
- **Password**: `house-demo`

### Default Portfolio

The demo trust "Smith Family Reserve" includes:
- **BTC** 1.2 on Binance (CEX)
- **USDC** 75,000 on Binance (CEX)
- **FLR** 50,000 on XMagnetic (DEX)
- **XRP** 10,000 on XMagnetic (DEX)
- **XLM** 50,000 on Cold Storage (XRP wallet)
- **RLUSD** 25,000 on Cold Storage (XRP wallet)
- **USDT** 25,000 on Cold Storage (XRP wallet)
- **SOL** 100 on Cold Storage (XRP wallet)

It uses the wallet structure "Treasury + actions", with example addresses that are made up and hold nothing.

## Project Structure

```
├── docs/                          # Architecture documentation
│   ├── non-custody-statement.md  # Phase 0 deliverable
│   ├── mandate.md                 # Mandate reference
│   ├── intent-schema.md          # Intent contract
│   ├── architecture.md           # Service map + data model
│   ├── build-phases.md           # Phase 0–6 build order
│   ├── wallet-structures.md      # Trust wallet structures (who holds which wallet, what House may do)
│   └── glossary.md               # Terms
├── prisma/
│   ├── schema.prisma             # Database schema (Trust, Book, Position, Lot, Intent, DecisionLog, etc.)
│   └── seed.ts                   # Demo seed script
├── tests/                        # Unit tests (bun test)
├── public/                        # Static assets
├── src/
│   ├── app/
│   │   ├── page.tsx               # Main route (auth gate + tabs)
│   │   ├── layout.tsx            # Root layout (fonts, SessionProvider)
│   │   ├── globals.css           # Design system (dark mode, glassmorphism)
│   │   └── api/                  # BFF API routes
│   │       ├── auth/             # NextAuth + register
│   │       ├── trust/            # Trust CRUD + positions + mandate + ethics + decisions + snapshots + mode + wallets
│   │       ├── portfolio/        # Portfolio snapshot (3-level hierarchy)
│   │       ├── advisory/         # Advisory opinion (regime + dry powder + allocation)
│   │       ├── foundation/       # Foundation status
│   │       └── flare/            # Flare MCP connection status
│   ├── components/
│   │   ├── ui/                   # shadcn/ui component library
│   │   ├── auth/                 # Login/signup modal
│   │   ├── onboarding/           # 6-page multi-page wizard + success overlay
│   │   ├── wallets/              # Wallet structure: the draft the forms edit, the drawing, the cards, the address fields
│   │   ├── house/                # Dashboard views (portfolio, trustee, mandate, history, wallets)
│   │   ├── portfolio/            # Pie chart + info cards + legend
│   │   └── advisory/             # Regime banner + dry powder + sleeve allocation + warnings
│   ├── server/
│   │   ├── domain/               # Type contracts (Intent, Mandate, Policy, Ethics, Book, etc.)
│   │   ├── services/            # Service interfaces (BookService, MarketService, PolicyEngine, Signer, AIHouse)
│   │   └── lib/                  # Price sources (CoinGecko, CCXT, Flare FTSO, Flare MCP client), reference prices, price aggregator, trust-book adapter
│   ├── lib/
│   │   ├── auth.ts               # NextAuth options
│   │   ├── auth-helpers.ts       # requireAuth() + getAuthUserId()
│   │   ├── db.ts                 # Prisma client
│   │   └── utils.ts              # Shared utilities
│   ├── hooks/                    # use-mobile
│   └── types/                    # next-auth.d.ts (module augmentation)
├── .env.example                  # Environment template
├── .gitignore
├── components.json               # shadcn/ui config
├── eslint.config.mjs
├── next.config.ts
├── package.json
├── postcss.config.mjs
├── tailwind.config.ts
└── tsconfig.json
```

## Key Design Decisions

### Non-Custody
The app **never holds seed phrases**. Trade keys are scoped (read-only for Observe, trade-no-withdraw for Confirm/Rules). The DB stores only a KMS reference, never the secret.

### Immutable Audit Trail
- Mandate versions are immutable rows — a change never overwrites history
- Ethics list versions are immutable — a later decision can be replayed against the list that was live that day
- Decision log is append-only — every accepted or rejected intent is logged

### Dry Powder Discipline
30% of NAV must always be in stablecoins ("dry powder") — ready for a good trade. Below 30% = warning. Below 20% = critical (force de-risk). This mirrors the casino bankroll principle: the House always keeps powder dry.

### Entry Price Tracking
Non-stablecoin assets collect an entry price during onboarding (per-unit cost in book currency). This becomes the cost basis for P&L tracking. Stablecoins are $1.00 by definition — no entry price needed.

## Scripts

```bash
bun run dev        # Start dev server (port 3000)
bun run lint        # ESLint check
bun run typecheck   # TypeScript check (app + tests) — `next build` also fails on type errors
bun test            # Unit tests (Bun's built-in runner)
bun run db:push     # Push schema to database
bun run db:generate # Regenerate Prisma client
bun prisma/seed.ts  # Seed demo data
```

## Tests

Unit tests live in `tests/` and run with Bun's built-in runner — no extra
dependencies or configuration:

```bash
bun test                    # everything
bun test tests/advisor.test.ts   # one file
bun test --test-name-pattern "kill switch"   # tests whose name matches
```

They cover the safety-critical pure logic and need no database or network:
the policy gate (check order, stop-on-reject, kill switch, universe, ethics),
the mode ladder, sleeve categorisation, the advisor (dry-powder zones,
allocation advice, warnings), the regime detector, the domain schemas, the
price aggregator, the Flare MCP client (against a local stand-in for Flare's
server in `tests/helpers/`) and the Flare status route.

Tests have their own `tsconfig` (`tests/tsconfig.json`) so the test runner's
type definitions stay out of the app. `bun run typecheck` checks both.

## License

Private — for family use only.

## Acknowledgements

Built on the construction plan outlined in `docs/build-phases.md`. The plan follows a phased approach (Phase 0–6) from mandate schema through to AI house service, ensuring the policy gate is built before any live order.
