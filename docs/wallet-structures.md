# House — Wallet structures

A trust's public addresses are only known once the trust exists. What
House can do in advance is keep a few clear structures ready: which
wallets a trust needs, who holds the keys to each, and what House is
ever allowed to do with it. The person creating the trust chooses one
structure and supplies an address for every wallet it needs.

The rules live in `src/server/domain/wallet-structures.ts` and are
covered by `tests/wallet-structures.test.ts`. What the app does with them
is covered by `tests/wallet-draft.test.ts`,
`tests/onboarding-wallets.test.ts` and `tests/trust-wallets-route.test.ts`.

## 1. The rules every structure keeps

Decided by the owner on 2026-12-14:

- **The trustee manages the trust alone.** The wallets that hold the
  trust's value are the trustee's.
- **Autonomous mode needs everyone's yes.** Before a trust may run in
  autonomous mode, the trustee and every beneficiary must approve. Each
  beneficiary approves from a wallet of their own, so every beneficiary
  has one.
- **Flare rewards come first.** The first things House will ever do on
  a chain are Flare rewards: wrap and unwrap FLR, delegate, claim. Each
  structure therefore has exactly one wallet House may act on, and that
  wallet is on Flare.
- **Flare, and — for a treasury — other chains.** Actions wallets and
  approval wallets are on Flare, because that is where the signatures
  and the rewards happen. A treasury wallet may also be on XRPL.

"House may act" is a promise about the future, not a feature. Nothing
in House can act today. When something can, the wallet marked for
rewards is the only address an automatic mode may ever touch — only for
rewards, and only after the approvals above. Every other wallet is
read-only for good.

## 2. One wallet

The trust's assets on Flare sit in a single wallet, which is also the
one that earns the rewards. The fewest wallets to create.

```mermaid
flowchart TB
  subgraph trustee["Trustee — holds these keys"]
    W["Trust wallet<br/>Flare"]
  end
  subgraph beneficiaries["Each beneficiary — holds their own keys"]
    A["Approval wallet<br/>Flare"]
  end
  W -. "House may act: rewards only, after approvals" .-> H((House))
  A -. "House only reads" .-> H
```

| Wallet           | Keys with   | Chain | How many              | House may                     |
|------------------|-------------|-------|-----------------------|-------------------------------|
| Trust wallet     | the trustee | Flare | exactly one           | act: rewards only, after approvals |
| Approval wallet  | a beneficiary | Flare | one per beneficiary | read only                     |

Suits a trust with 0 or 1 beneficiaries that keeps everything on Flare.
The trade is plain: an automatic mode could reach everything in the
one wallet.

## 3. Treasury + actions

What the trust keeps is held apart from a small wallet that earns the
rewards. An automatic mode can only ever reach the small one.

```mermaid
flowchart TB
  subgraph trustee["Trustee — holds these keys"]
    T1["Treasury wallet<br/>Flare or XRPL"]
    T2["Treasury wallet<br/>optional, e.g. a second chain"]
    X["Actions wallet<br/>Flare"]
  end
  subgraph beneficiaries["Each beneficiary — holds their own keys"]
    A["Approval wallet<br/>Flare"]
  end
  T1 -. "House only reads" .-> H((House))
  T2 -. "House only reads" .-> H
  X -. "House may act: rewards only, after approvals" .-> H
  A -. "House only reads" .-> H
```

| Wallet           | Keys with      | Chain         | How many              | House may                     |
|------------------|----------------|---------------|-----------------------|-------------------------------|
| Treasury wallet  | the trustee    | Flare or XRPL | one or more           | read only                     |
| Actions wallet   | the trustee    | Flare         | exactly one           | act: rewards only, after approvals |
| Approval wallet  | a beneficiary  | Flare         | one per beneficiary   | read only                     |

Suits any number of beneficiaries, a trust that keeps value outside
Flare, and any trust that may use an automatic mode later.

Two things to know about a treasury on XRPL:

- Flare's server cannot read XRPL. House records the address and leaves
  it at that; nothing checks it against the chain.
- An XRPL address is checked for its shape only. Its own checksum is
  not verified.

## 4. Choosing

Both structures can always be chosen. Nothing is chosen until the
person creating the trust chooses.

House points at one, with the reason:

| Known at that point                      | Points at          | Because                                                |
|------------------------------------------|--------------------|--------------------------------------------------------|
| 2 or more beneficiaries                  | Treasury + actions | more people depend on the trust                        |
| Trust type "investment club"             | Treasury + actions | several members' money                                 |
| anything else                            | One wallet         | enough for everything on Flare and at most one beneficiary |

A beneficiary who cannot hold a wallet — a child, say — has no place in
these structures. Under the rule above, such a beneficiary keeps the
trust out of autonomous mode. Whether that should be different, and
who would approve in that person's place, is the owner's to decide.

## 5. Addresses

House stores a public address and nothing else about a wallet. No key,
no seed, ever.

- **Flare**: `0x` followed by 40 hex characters. Typed in mixed case it
  must match its own checksum (EIP-55), which catches almost every
  typo. Lower case or upper case alone carries no checksum, so there is
  nothing to check. House keeps the address in checksummed case.
- **XRPL**: a classic address starting with `r`. Shape only.
- The zero address is refused, and so is any address used twice in one
  trust.

A well-formed address is not proof that whoever typed it holds the
keys. Only a signature from the wallet shows that, and House does not
ask for one yet.

## 6. Where it is in the app

**Onboarding, page 4 of 6 — "Wallet structure".** The wizard goes
through three stages:

1. **Choose.** A card per structure, with its drawing and who it suits.
   The recommended one carries a badge and its reason. Nothing is
   selected in advance.
2. **Checklist.** The wallets that have to exist before any address can
   be entered, and whose they are — including that every beneficiary
   creates an approval wallet on Flare and hands over its address.
3. **Addresses.** One field per wallet, checked while typing. A wrong
   address is marked where it is; what is still missing is listed at the
   bottom. "Next" stays disabled until the setup is complete.

The review page shows the structure with every address. The trust is
created with its wallets, or not at all: the server runs the same check
again and names what is wrong.

**Settings → Wallets.** The same drawing with the trust's addresses, and
"Edit wallets" for changing them. The tab uses the same cards and fields
as onboarding, and saving goes through the same check. Saving replaces
the trust's stored wallets with what is on the page.

A trust created before wallet structures existed has none. Its Wallets
tab starts with the choice. The demo trust gets "Treasury + actions"
with example addresses that hold nothing.

Beneficiaries are named on page 3 and cannot be added or removed once
the trust exists, so every approval wallet is asked for during onboarding.
Their details are kept with the trust. House sends no reports yet, and
the wizard says so.

**Stored** in the `TrustWallet` table (role, the beneficiary it belongs
to, a name, the chain, the address) and `Trust.walletStructure` on the
trust. The wallets are deleted with the trust.

**Served** by `GET` and `PUT /api/trust/wallets`, for the signed-in
user's own trust only. `GET` returns the structure (`null` until one is
chosen), every wallet, every beneficiary with the address of their
wallet, whether it all adds up (`complete`), and anything stored that
House cannot read back (`problems`). `PUT` takes the structure and one
entry per wallet; `422` means it does not add up, and the reasons are in
the message.

The parts are in `src/components/wallets/` (the draft the forms edit,
the drawing, the cards, the address fields) and are shared by onboarding
and the Wallets tab, so the two cannot drift apart.

A copy of House on an older database needs `bun run db:push` once before
this works. The change is additive; no data is lost.

## 7. Status

- **In place (step 2a):** the two structures, their rules, the address
  checks, and the tests.
- **In place (step 2b):** choosing a structure in onboarding, the
  addresses kept with the trust, the Wallets tab, the API, and the demo
  trust's wallets.
- **Not yet (step 2c):** reading what Flare says about the trustee's
  wallets. The addresses are stored; nothing looks at a chain yet.

## Related

- [Non-custody statement](./non-custody-statement.md)
- [Architecture map](./architecture.md)
- [Build phases](./build-phases.md)
- [Glossary](./glossary.md)
