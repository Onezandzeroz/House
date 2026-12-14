import { afterEach, describe, expect, mock, test } from "bun:test";
import { NextResponse } from "next/server";

import { HouseError } from "@/server/domain/errors";
import type {
  WalletSetup,
  WalletSetupView,
} from "@/server/domain/wallet-structures";
import type { Result } from "@/server/services/types";

/**
 * /api/trust/wallets — what the route does with the session and with the
 * service's answers. The route talks to both; the service and the
 * database are replaced here, and the app itself is checked with a real
 * trust for the storing part.
 */

const A = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";

const VIEW: WalletSetupView = {
  trustId: "trust-1",
  structure: "single",
  wallets: [
    {
      id: "w1",
      role: "trustee-wallet",
      label: "",
      chain: "flare",
      address: A,
      beneficiaryId: null,
      beneficiaryName: null,
    },
  ],
  beneficiaries: [],
  complete: true,
  problems: [],
};

const SETUP: WalletSetup = {
  structure: "single",
  wallets: [{ role: "trustee-wallet", chain: "flare", address: A }],
};

/** Creating a trust refused for a reason that is nobody's input. */
const createFails: () => Promise<Result<unknown>> = async () => ({
  ok: false,
  error: new HouseError("database-down", "The database is not answering."),
});

/** What the mocked service answers. Each test sets what it needs. */
const answers: {
  signedIn: boolean;
  /** The signed-in user's trust id, or null when they have no trust. */
  trustId: string | null;
  get: () => Promise<Result<WalletSetupView>>;
  set: (trustId: string, input: WalletSetup) => Promise<Result<WalletSetupView>>;
  create: () => Promise<Result<unknown>>;
  /** The last setup the route handed to the service, if any. */
  stored: WalletSetup | undefined;
  /** Every call the service received, in order. */
  calls: string[];
} = {
  signedIn: true,
  trustId: "trust-1",
  get: async () => ({ ok: true, value: VIEW }),
  set: async () => ({ ok: true, value: VIEW }),
  create: createFails,
  stored: undefined,
  calls: [],
};

// The route talks to the session and to the service; what is under test
// here is what it does with their answers.
mock.module("@/lib/auth-helpers", () => ({
  requireAuth: async () =>
    answers.signedIn
      ? { ok: true, userId: "user-1" }
      : {
          ok: false,
          response: NextResponse.json({ error: "unauthorized" }, { status: 401 }),
        },
}));

const fakeService = {
  getCurrentTrust: async (userId: string) => {
    answers.calls.push(`getCurrentTrust(${userId})`);
    return { ok: true, value: answers.trustId === null ? null : { id: answers.trustId } };
  },
  getWalletSetup: async (trustId: string) => {
    answers.calls.push(`getWalletSetup(${trustId})`);
    return answers.get();
  },
  setWalletSetup: async (trustId: string, input: WalletSetup) => {
    answers.calls.push(`setWalletSetup(${trustId})`);
    answers.stored = input;
    return answers.set(trustId, input);
  },
  createTrustWithPositions: async () => {
    answers.calls.push("createTrustWithPositions");
    return answers.create();
  },
};

mock.module("@/server/services/trust-service", () => ({
  createTrustService: () => fakeService,
}));

// Imported after the mocks, so the routes see them.
const { GET, PUT } = await import("@/app/api/trust/wallets/route");
const { POST: createTrust } = await import("@/app/api/trust/route");

afterEach(() => {
  answers.signedIn = true;
  answers.trustId = "trust-1";
  answers.get = async () => ({ ok: true, value: VIEW });
  answers.set = async () => ({ ok: true, value: VIEW });
  answers.create = createFails;
  answers.calls = [];
  answers.stored = undefined;
});

async function body(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

/** The whole answer, to compare against a known view. */
async function whole(response: Response) {
  return (await response.json()) as unknown;
}

function putRequest(payload: unknown, raw = false) {
  return new Request("http://localhost/api/trust/wallets", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: raw ? (payload as string) : JSON.stringify(payload),
  });
}

describe("GET /api/trust/wallets", () => {
  test("a signed-in user gets their trust's wallets, always fresh from the server", async () => {
    const response = await GET();

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await whole(response)).toEqual(VIEW);
    // The trust is the signed-in user's own: looked up by their id, never taken from a request.
    expect(answers.calls).toEqual(["getCurrentTrust(user-1)", "getWalletSetup(trust-1)"]);
  });

  test("a signed-out user gets 401, and nothing is read", async () => {
    answers.signedIn = false;

    const response = await GET();

    expect(response.status).toBe(401);
    expect(answers.calls).toEqual([]);
  });

  test("a user without a trust gets 404, and nothing is read", async () => {
    answers.trustId = null;

    const response = await GET();

    expect(response.status).toBe(404);
    expect(await body(response)).toEqual({ error: "no-trust" });
    expect(answers.calls).toEqual(["getCurrentTrust(user-1)"]);
  });

  test("a service error is passed on with its own message", async () => {
    answers.get = async () => ({
      ok: false,
      error: new HouseError("database-down", "The database is not answering."),
    });

    const response = await GET();

    expect(response.status).toBe(500);
    expect(await body(response)).toEqual({
      error: "database-down",
      message: "The database is not answering.",
    });
  });
});

describe("PUT /api/trust/wallets", () => {
  test("a fitting setup is stored and the trust's wallets come back", async () => {
    const response = await PUT(putRequest(SETUP));

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await whole(response)).toEqual(VIEW);
    expect(answers.calls).toEqual(["getCurrentTrust(user-1)", "setWalletSetup(trust-1)"]);
    expect(answers.stored).toEqual(SETUP);
  });

  test("a signed-out user gets 401, and nothing is stored", async () => {
    answers.signedIn = false;

    const response = await PUT(putRequest(SETUP));

    expect(response.status).toBe(401);
    expect(answers.calls).toEqual([]);
    expect(answers.stored).toBeUndefined();
  });

  test("a body that is not JSON gets 400, and nothing is stored", async () => {
    const response = await PUT(putRequest("{not json", true));

    expect(response.status).toBe(400);
    expect(await body(response)).toEqual({ error: "invalid-body" });
    expect(answers.stored).toBeUndefined();
  });

  test("a body that is not a wallet setup gets 400, with the place that is wrong", async () => {
    const response = await PUT(
      putRequest({ structure: "single", wallets: [{ role: "trustee-wallet", chain: "solana" }] }),
    );

    expect(response.status).toBe(400);
    const data = await body(response);
    expect(data.error).toBe("invalid-input");
    expect(data.message).toContain("wallets.0.chain");
    expect(data.message).toContain("wallets.0.address");
    expect(answers.stored).toBeUndefined();
  });

  test("a setup the service refuses gets 422, with the reasons", async () => {
    const duplicate: WalletSetup = {
      structure: "split",
      wallets: [
        { role: "treasury", chain: "flare", address: A },
        { role: "actions", chain: "flare", address: A },
      ],
    };
    answers.set = async () => ({
      ok: false,
      error: new HouseError("invalid-wallet-setup", "This address is also another treasury wallet."),
    });

    const response = await PUT(putRequest(duplicate));

    expect(response.status).toBe(422);
    expect(await body(response)).toEqual({
      error: "invalid-wallet-setup",
      message: "This address is also another treasury wallet.",
    });
  });

  test("a missing trust is 404", async () => {
    answers.set = async () => ({
      ok: false,
      error: new HouseError("trust-not-found", "Trust trust-1 not found."),
    });

    const response = await PUT(putRequest(SETUP));

    expect(response.status).toBe(404);
    expect((await body(response)).error).toBe("trust-not-found");
  });

  test("a service error is 500, with its own message", async () => {
    answers.set = async () => ({
      ok: false,
      error: new HouseError("database-down", "The database is not answering."),
    });

    const response = await PUT(putRequest(SETUP));

    expect(response.status).toBe(500);
    expect(await body(response)).toEqual({
      error: "database-down",
      message: "The database is not answering.",
    });
  });

  test("a thrown error becomes a 500 answer, not a crash", async () => {
    answers.set = async () => {
      throw new Error("connection reset");
    };

    const response = await PUT(putRequest(SETUP));

    expect(response.status).toBe(500);
    expect(await body(response)).toEqual({
      error: "trust-engine-failure",
      message: "connection reset",
    });
  });
});

describe("POST /api/trust — the wallets in onboarding", () => {
  /** An onboarding input that is complete except for its wallets. */
  function onboardingBody(wallets: unknown) {
    return {
      name: "Test Family Trust",
      trustType: "family-fund",
      bookCurrency: "USDC",
      trusteeName: "Test Trustee",
      beneficiaries: [{ ref: "row-1", name: "Ada", email: "ada@example.com" }],
      wallets,
      positions: [{ assetId: "BTC", quantity: "1", venue: "binance", venueKind: "cex" }],
    };
  }

  function postRequest(payload: unknown) {
    return new Request("http://localhost/api/trust", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }

  test("a trust cannot be created without wallets", async () => {
    answers.trustId = null;

    const response = await createTrust(
      postRequest({
        name: "Test Family Trust",
        trusteeName: "Test Trustee",
        beneficiaries: [],
        positions: [{ assetId: "BTC", quantity: "1", venue: "binance", venueKind: "cex" }],
      }),
    );

    expect(response.status).toBe(400);
    expect((await body(response)).error).toBe("invalid-input");
    expect(answers.calls).toEqual([]);
  });

  test("wallets that do not add up are refused with 422 and the reasons — not as a fault in House", async () => {
    answers.trustId = null;
    answers.create = async () => ({
      ok: false,
      error: new HouseError(
        "invalid-wallet-setup",
        "Add an approval wallet for Ada. This address is also another trust wallet.",
      ),
    });

    const response = await createTrust(
      postRequest(
        onboardingBody({
          structure: "single",
          wallets: [{ role: "trustee-wallet", chain: "flare", address: A }],
        }),
      ),
    );

    expect(response.status).toBe(422);
    expect(await body(response)).toEqual({
      error: "invalid-wallet-setup",
      message:
        "Add an approval wallet for Ada. This address is also another trust wallet.",
    });
  });

  test("another refusal is still 500", async () => {
    answers.trustId = null;

    const response = await createTrust(
      postRequest(
        onboardingBody({
          structure: "single",
          wallets: [
            { role: "trustee-wallet", chain: "flare", address: A },
            {
              role: "beneficiary",
              beneficiaryId: "row-1",
              chain: "flare",
              address: "0xfB6916095ca1df60bB79Ce92cE3Ea74c37c5d359",
            },
          ],
        }),
      ),
    );

    expect(answers.calls).toEqual(["getCurrentTrust(user-1)", "createTrustWithPositions"]);
    expect(response.status).toBe(500);
    expect(await body(response)).toEqual({
      error: "database-down",
      message: "The database is not answering.",
    });
  });
});
