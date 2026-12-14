# House — Wallet structures

A trust's public addresses are only known once the trust exists. What
House can do in advance is keep a few clear structures ready: which
wallets a trust needs, who holds the keys to each, and what House is
ever allowed to do with it. The person creating the trust chooses one
structure and supplies an address for every wallet it needs.

The rules live in `src/server/domain/wallet-structures.ts` and are
covered by `tests/wallet-structures.test.ts`.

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

## 6. Status

- **In place (step 2a):** the two structures, their rules, the address
  checks, and the tests.
- **Not yet (steps 2b and 2c):** choosing a structure in onboarding and
  keeping the addresses with the trust, and reading what Flare says
  about the trustee's wallets.

## Related

- [Non-custody statement](./non-custody-statement.md)
- [Architecture map](./architecture.md)
- [Build phases](./build-phases.md)
- [Glossary](./glossary.md)
