import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth-helpers";
import {
  getFlareMcpClient,
  type ChainStatus,
  type FlareMcpHealth,
  type FlareNetwork,
} from "@/server/lib/flare-mcp-client";

/**
 * GET /api/flare/status — is Flare's MCP server answering, and how is
 * the chain doing.
 *
 * Signed-in users only. The answer is the same for every trust: it
 * describes House's connection to Flare, not anyone's holdings. Nothing
 * here changes anything — the server is read-only, and this route only
 * reports on it.
 *
 * It answers 200 even when Flare cannot be reached. That is a fact to
 * report (`reachable: false`, and why), not a fault in House: prices
 * then come from the other sources.
 */

export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

/** What the route reports about the connection. */
export interface FlareStatus {
  /** When this was answered. */
  checkedAt: string;
  /** The endpoint asked, without anything that could be a credential. */
  url: string;
  /** The network every call asks for. */
  network: FlareNetwork;
  /** The server answered this call. */
  reachable: boolean;
  /** Why it did not, in the client's words. */
  error: { code: string; message: string } | null;
  /** Health of the chain, as the server reports it. */
  chain: ChainStatus | null;
  /** While set, the client is refusing to call the server after
   *  repeated failures or a rate limit. */
  pausedUntil: string | null;
  /** The last failure of any kind, even if calls work again now. */
  lastError: FlareMcpHealth["lastError"];
  /** When a call last succeeded. */
  lastSuccessAt: string | null;
  /** Name and version of the server, from its last successful handshake. */
  server: FlareMcpHealth["server"];
}

/** The endpoint as it is safe to show: no user, password, query or fragment. */
export function publicUrl(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return "(not a valid URL)";
  }
}

export async function GET() {
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;

  const client = getFlareMcpClient();
  const chain = await client.getChainStatus();
  const health = client.getHealth();

  const status: FlareStatus = {
    checkedAt: new Date().toISOString(),
    url: publicUrl(health.url),
    network: health.network,
    reachable: chain.ok,
    error: chain.ok ? null : { code: chain.error.code, message: chain.error.message },
    chain: chain.ok ? chain.value : null,
    pausedUntil: health.pausedUntil === null ? null : new Date(health.pausedUntil).toISOString(),
    lastError: health.lastError,
    lastSuccessAt:
      health.lastSuccessAt === null ? null : new Date(health.lastSuccessAt).toISOString(),
    server: health.server,
  };

  return NextResponse.json(status, { headers: NO_STORE });
}
