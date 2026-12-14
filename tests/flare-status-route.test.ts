import { afterEach, describe, expect, mock, test } from "bun:test";
import { NextResponse } from "next/server";

import { HouseError } from "@/server/domain/errors";
import type {
  ChainStatus,
  FlareMcpClient,
  FlareMcpHealth,
} from "@/server/lib/flare-mcp-client";
import type { Result } from "@/server/services/types";

const HEALTHY: ChainStatus = {
  network: "flare",
  healthy: true,
  chainId: 14,
  syncing: false,
  rpcLatencyMs: 16,
  latestBlock: { number: "76829767", ageSeconds: 1 },
  flareSystemsProtocol: { votingRoundId: 1542518, rewardEpochId: 459 },
};

const UNREACHABLE: Result<ChainStatus> = {
  ok: false,
  error: new HouseError("flare-mcp-unreachable", "fetch failed"),
};

/** What the mocked client answers. Each test sets what it needs. */
const answers: {
  chain: () => Promise<Result<ChainStatus>>;
  health: FlareMcpHealth;
  signedIn: boolean;
  calls: number;
} = {
  chain: async () => ({ ok: true, value: HEALTHY }),
  health: {
    // A URL carrying every kind of thing that must not be shown back.
    url: "https://placeholder-user:placeholder-password@mcp.flare.network/mcp?token=placeholder#placeholder",
    network: "flare",
    configured: true,
    operations: 5,
    consecutiveFailures: 0,
    pausedUntil: null,
    lastSuccessAt: Date.UTC(2026, 11, 14, 13, 21, 4),
    lastError: { at: Date.UTC(2026, 11, 14, 13, 20, 0), code: "flare-mcp-timeout", message: "slow" },
    server: { name: "flare-mcp", version: "1.0.8" },
  },
  signedIn: true,
  calls: 0,
};

// The route talks to the session and to Flare; what is under test here
// is what it does with their answers.
mock.module("@/lib/auth-helpers", () => ({
  requireAuth: async () =>
    answers.signedIn
      ? { ok: true, userId: "user-1" }
      : {
          ok: false,
          response: NextResponse.json({ error: "unauthorized" }, { status: 401 }),
        },
}));

const fakeClient: FlareMcpClient = {
  getPrices: async () => ({ ok: true, value: { readings: {}, observedAt: null, noFeed: [] } }),
  listFeeds: async () => ({ ok: true, value: [] }),
  getChainStatus: async () => {
    answers.calls += 1;
    return answers.chain();
  },
  getNetworkInfo: async () => ({ ok: true, value: [] }),
  getContractAddress: async () => ({ ok: true, value: "0x7bde3df0624114edb3a67dfe6753e62f4e7c1d20" }),
  getHealth: () => answers.health,
  invalidate: () => undefined,
};

mock.module("@/server/lib/flare-mcp-client", () => ({
  getFlareMcpClient: () => fakeClient,
}));

// Imported after the mocks, so the route sees them.
const { GET, publicUrl } = await import("@/app/api/flare/status/route");

afterEach(() => {
  answers.chain = async () => ({ ok: true, value: HEALTHY });
  answers.signedIn = true;
  answers.calls = 0;
});

async function body(response: Response) {
  return (await response.json()) as Record<string, unknown>;
}

describe("GET /api/flare/status", () => {
  test("a signed-in user learns that Flare answers and how the chain is", async () => {
    const response = await GET();
    const status = await body(response);

    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(status).toMatchObject({
      network: "flare",
      reachable: true,
      error: null,
      chain: HEALTHY,
      pausedUntil: null,
      server: { name: "flare-mcp", version: "1.0.8" },
      lastSuccessAt: "2026-12-14T13:21:04.000Z",
      lastError: { code: "flare-mcp-timeout", message: "slow" },
    });
    expect(typeof status.checkedAt).toBe("string");
  });

  test("the endpoint is shown without anything that could be a credential", async () => {
    const status = await body(await GET());

    expect(status.url).toBe("https://mcp.flare.network/mcp");
    // User, password, query and fragment all went: none of them is in the answer.
    expect(JSON.stringify(status)).not.toContain("placeholder");
  });

  test("an unreachable Flare is reported as such, not as a fault in House", async () => {
    answers.chain = async () => UNREACHABLE;
    answers.health = {
      ...answers.health,
      pausedUntil: Date.UTC(2026, 11, 14, 13, 25, 0),
      lastSuccessAt: null,
      server: null,
      lastError: { at: 1797254700000, code: "flare-mcp-unreachable", message: "fetch failed" },
    };

    const response = await GET();
    const status = await body(response);

    expect(response.status).toBe(200);
    expect(status).toMatchObject({
      reachable: false,
      error: { code: "flare-mcp-unreachable", message: "fetch failed" },
      chain: null,
      pausedUntil: "2026-12-14T13:25:00.000Z",
      lastSuccessAt: null,
      server: null,
    });
  });

  test("a user who is not signed in is refused, and Flare is not asked", async () => {
    answers.signedIn = false;

    const response = await GET();

    expect(response.status).toBe(401);
    expect(answers.calls).toBe(0);
  });
});

describe("the endpoint as it is shown", () => {
  test("keeps scheme, host and path; drops the rest", () => {
    expect(publicUrl("http://127.0.0.1:8080/mcp")).toBe("http://127.0.0.1:8080/mcp");
    expect(publicUrl("https://u:p@example.com/mcp?x=1#y")).toBe("https://example.com/mcp");
  });

  test("says so when the configured URL is not one", () => {
    expect(publicUrl("not a url")).toBe("(not a valid URL)");
  });
});
