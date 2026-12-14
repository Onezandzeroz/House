import { NextResponse } from "next/server";

import { requireAuth } from "@/lib/auth-helpers";
import { WalletSetupSchema } from "@/server/domain/wallet-structures";
import { createTrustService } from "@/server/services/trust-service";

/**
 * /api/trust/wallets — the trust's wallet structure and public addresses
 * (step 2b; docs/wallet-structures.md).
 *
 * GET  → the structure (null until one is chosen), every stored wallet,
 *        and every beneficiary with the address of their wallet.
 * PUT  → body: the structure and one address per wallet it needs
 *        (`WalletSetupSchema`). It is checked against the structure and
 *        the trust's beneficiaries before anything is replaced.
 *
 *        400 invalid-input        the body is not a wallet setup
 *        422 invalid-wallet-setup it is a setup, but not one that fits
 *                                 the structure — the reasons are in `message`
 *        404 no-trust             the signed-in user has no trust
 *
 * Only public addresses travel here, never a key. The trust is always
 * the signed-in user's own, looked up by `requireAuth()` — never taken
 * from the request.
 */

export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store, no-cache, must-revalidate",
};

/**
 * Auth + "the signed-in user's trust". Returns the trustId the service
 * methods take, or a ready 401/404/500 response the route returns as is.
 */
async function getTrustIdForUser(): Promise<
  { ok: true; trustId: string } | { ok: false; response: Response }
> {
  const auth = await requireAuth();
  if (!auth.ok) return { ok: false, response: auth.response };

  const service = createTrustService();
  const r = await service.getCurrentTrust(auth.userId);
  if (!r.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: r.error.code, message: r.error.message },
        { status: 500, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  if (!r.value) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "no-trust" },
        { status: 404, headers: { "Cache-Control": "no-store" } },
      ),
    };
  }
  return { ok: true, trustId: r.value.id };
}

function failure(error: { code: string; message: string }): NextResponse {
  const status =
    error.code === "invalid-wallet-setup"
      ? 422
      : error.code === "trust-not-found"
        ? 404
        : 500;
  return NextResponse.json({ error: error.code, message: error.message }, {
    status,
    headers: NO_STORE,
  });
}

export async function GET() {
  try {
    const lookup = await getTrustIdForUser();
    if (!lookup.ok) return lookup.response;

    const r = await createTrustService().getWalletSetup(lookup.trustId);
    return r.ok ? NextResponse.json(r.value, { headers: NO_STORE }) : failure(r.error);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "trust-engine-failure", message },
      { status: 500, headers: NO_STORE },
    );
  }
}

export async function PUT(req: Request) {
  try {
    const lookup = await getTrustIdForUser();
    if (!lookup.ok) return lookup.response;

    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: "invalid-body" },
        { status: 400, headers: NO_STORE },
      );
    }

    const parsed = WalletSetupSchema.safeParse(body);
    if (!parsed.success) {
      const detail = parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
      return NextResponse.json(
        { error: "invalid-input", message: detail },
        { status: 400, headers: NO_STORE },
      );
    }

    const r = await createTrustService().setWalletSetup(lookup.trustId, parsed.data);
    return r.ok ? NextResponse.json(r.value, { headers: NO_STORE }) : failure(r.error);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { error: "trust-engine-failure", message },
      { status: 500, headers: NO_STORE },
    );
  }
}
