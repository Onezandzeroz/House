import { getAddress } from "ethers";

/**
 * Public address checks — the only thing House ever stores about a wallet.
 *
 * House never sees a private key. What it can do is make sure the string
 * typed in is a well-formed address for its chain, so a slip of the
 * keyboard does not point the trust's picture of itself at an address
 * nobody controls.
 *
 *   Flare (like every EVM chain): 0x + 40 hex characters. Typed in mixed
 *     case it must carry a valid EIP-55 checksum, which catches almost
 *     every typo. All-lower or all-upper case has no checksum to check,
 *     which is why the UI asks for the address as the wallet shows it.
 *     The zero address is refused: nothing can be done from it.
 *   XRPL: a classic "r…" address. Only its shape is checked here; XRPL's
 *     own checksum is not verified.
 *
 * A well-formed address is not proof that the person who typed it holds
 * the keys. Only a signature from the wallet shows that.
 *
 * Pure, and safe to import from a component (onboarding checks addresses
 * as they are typed).
 */

/** The chains a trust wallet can be on. */
export const AddressChain = {
  Flare: "flare",
  Xrpl: "xrpl",
} as const;
export type AddressChain = (typeof AddressChain)[keyof typeof AddressChain];

/** Why an address was refused. */
export type AddressProblem = "not-an-address" | "zero-address" | "checksum";

export type AddressCheck =
  | {
      ok: true;
      /** The address in the form House stores and shows. */
      address: string;
      /** A checksum was there to check, and it matched. */
      verified: boolean;
    }
  | { ok: false; reason: AddressProblem };

const EVM_BODY = /^[0-9a-fA-F]{40}$/;
const XRPL_ADDRESS = /^r[1-9A-HJ-NP-Za-km-z]{23,34}$/;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

/** The chain's name as a person writes it. */
export function chainName(chain: AddressChain): string {
  return chain === AddressChain.Flare ? "Flare" : "XRPL";
}

/** One line a person can act on, for a refused address. */
export function addressProblemMessage(reason: AddressProblem, chain: AddressChain): string {
  switch (reason) {
    case "not-an-address":
      return chain === AddressChain.Flare
        ? "Not a Flare address. It starts with 0x followed by 40 hex characters."
        : "Not an XRPL address. It starts with r, followed by 23 to 34 letters and digits.";
    case "zero-address":
      return "That is the zero address. Nothing can be done from it.";
    case "checksum":
      return "The address does not match its own checksum — a letter is probably mistyped. Copy it again from the wallet.";
  }
}

/**
 * Check an address for its chain. A good address comes back in the form
 * House stores it in: Flare addresses in checksummed case, XRPL as typed.
 */
export function checkAddress(chain: AddressChain, input: string): AddressCheck {
  const value = input.trim();

  if (chain === AddressChain.Xrpl) {
    if (!XRPL_ADDRESS.test(value)) return { ok: false, reason: "not-an-address" };
    return { ok: true, address: value, verified: false };
  }

  if (!/^0x/i.test(value) || !EVM_BODY.test(value.slice(2))) {
    return { ok: false, reason: "not-an-address" };
  }
  const body = value.slice(2);
  if (body.replace(/0/g, "").length === 0) {
    return { ok: false, reason: "zero-address" };
  }

  const mixedCase = /[a-f]/.test(body) && /[A-F]/.test(body);
  try {
    // Throws when a mixed-case address fails its checksum; otherwise
    // returns the address in checksummed case.
    const address = getAddress(`0x${body}`);
    return { ok: true, address, verified: mixedCase };
  } catch {
    return { ok: false, reason: "checksum" };
  }
}
