import {
  Client,
  SdkError,
  SdkErrorCode,
  SdkHttpError,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import { z } from "zod";

import { HouseError } from "../domain/errors";
import type { Result } from "../services/types";

/**
 * Flare MCP client — House's door to Flare's Model Context Protocol server.
 *
 * Flare hosts the server (default https://mcp.flare.network/mcp). It needs
 * no key, is read-only, and answers over Streamable HTTP. It gives House
 * the FTSO price feeds, Flare chain status and network information, and
 * the protocol's contract registry.
 *
 * Three rules shape this module:
 *
 *   1. It never throws at a caller and never slows the app down. Every
 *      method returns a Result. Calls time out, are cached, and share one
 *      request when they arrive together. After repeated failures the
 *      client pauses itself for two minutes, so a Flare outage costs the
 *      portfolio page one fast "paused" answer instead of a wait.
 *   2. Everything the server sends is external input. Each response is
 *      parsed with a zod schema before anything reads it, and fields House
 *      does not use are dropped. A response is data; nothing in it is ever
 *      followed as an instruction.
 *   3. The server answers for one network. A response naming another
 *      network than the one House asked for is rejected, so testnet prices
 *      can never pass for mainnet.
 *
 * The server is stateless, so every operation opens a connection, does its
 * calls and closes it again. Nothing lingers between requests, which is
 * what a Next.js server process (or several) can rely on.
 *
 * This module is server-only: it must never be imported from a component.
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const FLARE_NETWORKS = ["flare", "coston2", "songbird", "coston"] as const;
/** A Flare network the MCP server knows: mainnet, the two testnets, canary. */
export type FlareNetwork = (typeof FLARE_NETWORKS)[number];

/** Flare's hosted MCP server. */
export const DEFAULT_FLARE_MCP_URL = "https://mcp.flare.network/mcp";
const DEFAULT_TIMEOUT_MS = 8_000;

export interface FlareMcpConfig {
  /** The server's Streamable HTTP endpoint. */
  url: string;
  /** Which Flare network every call asks for. */
  network: FlareNetwork;
  /** Per HTTP request, the handshake included. */
  timeoutMs: number;
}

/** Environment variables by name, as `process.env` gives them. */
export type Environment = Readonly<Record<string, string | undefined>>;

/**
 * Read the configuration from the environment. An unset or unusable value
 * gives the default, except for the URL: a URL that is not http(s) is kept
 * as given, and the client reports it as `flare-mcp-bad-config` instead of
 * quietly falling back to some other server.
 *
 *   FLARE_MCP_URL         server endpoint     (default: Flare's hosted server)
 *   FLARE_MCP_NETWORK     flare | coston2 | songbird | coston
 *   FLARE_MCP_TIMEOUT_MS  per-request timeout (default 8000)
 */
export function loadFlareMcpConfig(env: Environment = process.env): FlareMcpConfig {
  const network = env.FLARE_MCP_NETWORK?.trim().toLowerCase();
  const timeout = Number(env.FLARE_MCP_TIMEOUT_MS);
  return {
    url: env.FLARE_MCP_URL?.trim() || DEFAULT_FLARE_MCP_URL,
    network: FLARE_NETWORKS.find((n) => n === network) ?? "flare",
    timeoutMs:
      Number.isFinite(timeout) && timeout >= 100 ? Math.round(timeout) : DEFAULT_TIMEOUT_MS,
  };
}

// ---------------------------------------------------------------------------
// Response schemas — what the server is allowed to tell us
// ---------------------------------------------------------------------------

const FEED_ID = /^0x[0-9a-f]{42}$/i;
const UNSIGNED_INT = /^\d{1,78}$/;
const UNSIGNED_DECIMAL = /^\d{1,60}(\.\d{1,30})?$/;

const TimestampSchema = z.union([
  z.string().regex(UNSIGNED_INT),
  z.number().int().nonnegative(),
]);

/** One current feed value, as `ftso_get_feeds` returns it. */
const FeedReadingSchema = z.object({
  name: z.string().min(1).max(64),
  feedId: z.string().regex(FEED_ID),
  /** The raw on-chain integer. */
  value: z.string().regex(UNSIGNED_INT),
  decimals: z.number().int().min(0).max(18),
  /** `value / 10^decimals`, as a decimal string. */
  price: z.string().regex(UNSIGNED_DECIMAL),
});

const GetFeedsResultSchema = z.object({
  network: z.string().min(1).max(32),
  timestamp: TimestampSchema.optional(),
  feeds: z.array(FeedReadingSchema).max(50).optional(),
  /** Feeds the server does not have. They never carry a price. */
  unknownFeeds: z.array(z.object({ name: z.string().min(1).max(64) })).max(50).optional(),
});

const FeedListResultSchema = z.object({
  network: z.string().min(1).max(32),
  feeds: z
    .array(
      z.object({
        feedId: z.string().regex(FEED_ID),
        name: z.string().min(1).max(64),
        category: z.string().min(1).max(32),
        index: z.number().int().nonnegative(),
      }),
    )
    .max(2000),
});

const ChainStatusSchema = z.object({
  network: z.string().min(1).max(32),
  healthy: z.boolean(),
  chainId: z.number().int(),
  syncing: z.boolean(),
  rpcLatencyMs: z.number().nonnegative().optional(),
  avgBlockTimeSeconds: z.number().nonnegative().optional(),
  latestBlock: z
    .object({
      number: z.string().regex(UNSIGNED_INT),
      timestamp: z.string().max(40).optional(),
      ageSeconds: z.number().nonnegative().optional(),
    })
    .optional(),
  flareSystemsProtocol: z
    .object({
      votingRoundId: z.number().int().nonnegative(),
      rewardEpochId: z.number().int().nonnegative(),
    })
    .optional(),
});

const NetworkInfoSchema = z.object({
  network: z.string().min(1).max(32),
  chainId: z.number().int(),
  chainName: z.string().min(1).max(64),
  nativeCurrency: z.string().min(1).max(16),
  testnet: z.boolean(),
});

const NetworkInfoResultSchema = z.object({
  networks: z.array(NetworkInfoSchema).min(1).max(8),
});

const ContractAddressResultSchema = z.object({
  network: z.string().min(1).max(32),
  name: z.string().min(1).max(64),
  address: z.string().regex(/^0x[0-9a-f]{40}$/i),
});

// ---------------------------------------------------------------------------
// Public result types
// ---------------------------------------------------------------------------

/** A USD price the FTSO oracle published for an asset House holds or tracks. */
export interface FtsoPrices {
  /** Lowercase House asset id → USD. Only assets with an FTSO feed. */
  readings: Record<string, number>;
  /** Unix seconds of the on-chain reading, when the server sent one. */
  observedAt: number | null;
  /** The requested asset ids that have no FTSO feed. Never priced. */
  noFeed: string[];
}

/** One feed configured on the network. */
export interface FtsoFeed {
  /** e.g. "BTC/USD". */
  name: string;
  feedId: string;
  category: string;
}

/** Health and status of the Flare network, as the server reports it. */
export interface ChainStatus {
  network: string;
  healthy: boolean;
  chainId: number;
  syncing: boolean;
  rpcLatencyMs?: number;
  avgBlockTimeSeconds?: number;
  latestBlock?: { number: string; timestamp?: string; ageSeconds?: number };
  flareSystemsProtocol?: { votingRoundId: number; rewardEpochId: number };
}

export interface FlareNetworkInfo {
  network: string;
  chainId: number;
  chainName: string;
  nativeCurrency: string;
  testnet: boolean;
}

/** What the client knows about its own dealings with the server. */
export interface FlareMcpHealth {
  url: string;
  network: FlareNetwork;
  /** Config is usable (the URL is http(s)). */
  configured: boolean;
  /** Calls that reached the server. Each is a handshake plus one tool call
   *  (four HTTP requests: the handshake's two, the call, and the stream
   *  probe the client library always makes afterwards). */
  operations: number;
  consecutiveFailures: number;
  /** Calls are refused without contacting the server until this epoch ms. */
  pausedUntil: number | null;
  lastSuccessAt: number | null;
  lastError: { at: number; code: string; message: string } | null;
  /** Name and version from the last successful handshake. */
  server: { name: string; version: string } | null;
}

export interface FlareMcpClient {
  /** Current FTSO prices for the asset ids given. */
  getPrices(assetIds: string[]): Promise<Result<FtsoPrices>>;
  /** The feeds configured on the network. */
  listFeeds(): Promise<Result<FtsoFeed[]>>;
  getChainStatus(): Promise<Result<ChainStatus>>;
  getNetworkInfo(): Promise<Result<FlareNetworkInfo[]>>;
  /** Address of a named contract in Flare's protocol registry, e.g. "FtsoV2". */
  getContractAddress(name: string): Promise<Result<string>>;
  getHealth(): FlareMcpHealth;
  /** Forget every cached answer. */
  invalidate(): void;
}

// ---------------------------------------------------------------------------
// Failure handling
// ---------------------------------------------------------------------------

/** Why a call failed. The first three are the server's or network's fault. */
type Failure = "unreachable" | "timeout" | "rate-limited";

const FAILURE_CODE: Record<Failure, string> = {
  unreachable: "flare-mcp-unreachable",
  timeout: "flare-mcp-timeout",
  "rate-limited": "flare-mcp-rate-limited",
};

/** Consecutive failures after which the client pauses itself. */
export const CIRCUIT_FAILURE_THRESHOLD = 3;
/** How long the client stays paused after repeated failures. */
export const CIRCUIT_PAUSE_MS = 2 * 60 * 1000;
/** Longest pause a server's Retry-After may ask for. */
const MAX_RATE_LIMIT_PAUSE_MS = 5 * 60 * 1000;
/** Pause when the server rate-limits without saying for how long. */
const DEFAULT_RATE_LIMIT_PAUSE_MS = 60 * 1000;

const CLIENT_NAME = "house-flare-mcp-client";
const CLIENT_VERSION = "0.1.0";

/** The server takes at most this many feeds per call. */
const MAX_FEEDS_PER_CALL = 50;

/** Cache lifetimes. Prices move; the registry does not. */
const TTL_MS = {
  feeds: 60 * 1000,
  feedList: 5 * 60 * 1000,
  chainStatus: 15 * 1000,
  networkInfo: 10 * 60 * 1000,
  contractAddress: 10 * 60 * 1000,
};

interface Classified {
  kind: Failure;
  message: string;
  /** For a rate limit: how long the server asked us to wait. */
  retryAfterMs?: number;
}

/**
 * Say which kind of failure an error from the client library is. The
 * library reports a rate limit as an HTTP error with a status but drops
 * the headers, so a 429's Retry-After is read where the response is
 * fetched (`retryAfterMs`); a timeout shows up either as the library's
 * own code or as the abort of the underlying fetch.
 */
function classifyError(err: unknown, retryAfterMs?: number): Classified {
  const describe = (e: unknown) =>
    e instanceof Error ? e.message.slice(0, 300) : String(err).slice(0, 300);

  if (err instanceof SdkHttpError) {
    if (err.status === 429) {
      return { kind: "rate-limited", message: describe(err), retryAfterMs };
    }
    return { kind: "unreachable", message: `HTTP ${err.status}: ${describe(err)}` };
  }
  if (err instanceof SdkError && err.code === SdkErrorCode.RequestTimeout) {
    return { kind: "timeout", message: describe(err) };
  }

  // A fetch that hit the per-request deadline aborts with a TimeoutError
  // (or an AbortError); it may sit at the top or under `cause`.
  let cursor: unknown = err;
  for (let depth = 0; cursor != null && depth < 5; depth++) {
    const name = (cursor as { name?: unknown }).name;
    if (name === "TimeoutError" || name === "AbortError") {
      return { kind: "timeout", message: describe(err) };
    }
    cursor = (cursor as { cause?: unknown }).cause;
  }
  return { kind: "unreachable", message: describe(err) };
}

/**
 * A Retry-After header as a pause in ms: a number of seconds, or the
 * HTTP-date form. Undefined when it is missing or unreadable.
 */
function parseRetryAfter(value: string | null): number | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds)) return seconds >= 0 ? seconds * 1000 : undefined;
  const at = Date.parse(trimmed);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

function toPrice(raw: string): number | null {
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** The asset a feed name prices: "BTC/USD" → "btc". Other quotes are skipped. */
function feedAssetId(name: string): string | null {
  const [base, quote] = name.split("/");
  if (!base || quote !== "USD") return null;
  return base.toLowerCase();
}

/** The prices in one `ftso_get_feeds` answer, by asset id. */
function readingsOf(feeds: z.infer<typeof FeedReadingSchema>[]): Record<string, number> {
  const readings: Record<string, number> = {};
  for (const feed of feeds) {
    const assetId = feedAssetId(feed.name);
    const price = toPrice(feed.price);
    // A feed House cannot place, or a price that is not one, is left out.
    if (assetId && price !== null) readings[assetId] = price;
  }
  return readings;
}

/** One cached `ftso_get_feeds` answer. */
interface FeedChunk {
  readings: Record<string, number>;
  observedAt: number | null;
}

function chunksOf<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

function err(code: string, message: string): HouseError {
  return new HouseError(code, message);
}

// ---------------------------------------------------------------------------
// The client
// ---------------------------------------------------------------------------

interface CacheEntry {
  at: number;
  value: unknown;
}

export interface FlareMcpClientOptions {
  now?: () => number;
}

class HouseFlareMcpClient implements FlareMcpClient {
  private readonly config: FlareMcpConfig;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<Result<unknown>>>();
  private readonly health: FlareMcpHealth;

  constructor(config: FlareMcpConfig, options: FlareMcpClientOptions = {}) {
    this.config = config;
    this.now = options.now ?? (() => Date.now());
    this.health = {
      url: config.url,
      network: config.network,
      configured: isUsableUrl(config.url),
      operations: 0,
      consecutiveFailures: 0,
      pausedUntil: null,
      lastSuccessAt: null,
      lastError: null,
      server: null,
    };
  }

  getHealth(): FlareMcpHealth {
    return { ...this.health };
  }

  invalidate(): void {
    this.cache.clear();
  }

  async getPrices(assetIds: string[]): Promise<Result<FtsoPrices>> {
    // Only ask for feeds the network has. Asking only for unknown feeds
    // makes the server answer with an error rather than an empty list.
    const feeds = await this.listFeeds();
    if (!feeds.ok) return feeds;

    const wanted = new Set(assetIds.map((id) => id.toLowerCase()));
    const feedByAsset = new Map<string, string>();
    for (const feed of feeds.value) {
      const assetId = feedAssetId(feed.name);
      if (assetId && wanted.has(assetId)) feedByAsset.set(assetId, feed.name);
    }
    const noFeed = [...wanted].filter((id) => !feedByAsset.has(id)).sort();
    const names = [...new Set(feedByAsset.values())].sort();
    const prices: FtsoPrices = { readings: {}, observedAt: null, noFeed };

    for (const chunk of chunksOf(names, MAX_FEEDS_PER_CALL)) {
      const result = await this.cached(
        `feeds:${chunk.join(",")}`,
        TTL_MS.feeds,
        () =>
          this.run(
            "ftso_get_feeds",
            { feeds: chunk },
            GetFeedsResultSchema,
            (data): FeedChunk => ({
              readings: readingsOf(data.feeds ?? []),
              observedAt: data.timestamp === undefined ? null : Number(data.timestamp),
            }),
          ),
      );
      if (!result.ok) return result;

      for (const [assetId, price] of Object.entries(result.value.readings)) {
        if (wanted.has(assetId) && prices.readings[assetId] === undefined) {
          prices.readings[assetId] = price;
        }
      }
      prices.observedAt ??= result.value.observedAt;
    }
    return { ok: true, value: prices };
  }

  listFeeds(): Promise<Result<FtsoFeed[]>> {
    return this.cached(`feed-list:${this.config.network}`, TTL_MS.feedList, () =>
      this.run("ftso_list_feeds", {}, FeedListResultSchema, (data) =>
        data.feeds.map((feed) => ({
          name: feed.name,
          feedId: feed.feedId,
          category: feed.category,
        })),
      ),
    );
  }

  getChainStatus(): Promise<Result<ChainStatus>> {
    return this.cached(`chain-status:${this.config.network}`, TTL_MS.chainStatus, () =>
      this.run("chain_get_status", {}, ChainStatusSchema, (data) => data),
    );
  }

  getNetworkInfo(): Promise<Result<FlareNetworkInfo[]>> {
    // Asked without a network: this tool lists every network the server
    // knows, and naming one would narrow the answer to it.
    return this.cached(`network-info`, TTL_MS.networkInfo, () =>
      this.run("network_get_info", {}, NetworkInfoResultSchema, (data) => data.networks, "server"),
    );
  }

  getContractAddress(name: string): Promise<Result<string>> {
    return this.cached(`contract:${this.config.network}:${name}`, TTL_MS.contractAddress, () =>
      this.run("registry_get_contract_address", { name }, ContractAddressResultSchema, (data) => {
        if (data.name !== name) {
          throw new z.ZodError([
            { code: "custom", path: ["name"], message: `answered for "${data.name}"` },
          ]);
        }
        return data.address;
      }),
    );
  }

  // -----------------------------------------------------------------------
  // Internals
  // -----------------------------------------------------------------------

  /**
   * Answer from the cache, or run `load` once for everyone asking at the
   * same time. Only successes are cached: a failure is retried on the next
   * call, subject to the pause below.
   */
  private async cached<T>(
    key: string,
    ttlMs: number,
    load: () => Promise<Result<T>>,
  ): Promise<Result<T>> {
    const hit = this.cache.get(key);
    if (hit && this.now() - hit.at < ttlMs) return { ok: true, value: hit.value as T };

    const pending = this.inFlight.get(key);
    if (pending) return pending as Promise<Result<T>>;

    const task = load().then((result) => {
      if (result.ok) this.cache.set(key, { at: this.now(), value: result.value });
      this.inFlight.delete(key);
      return result;
    });
    this.inFlight.set(key, task as Promise<Result<unknown>>);
    return task;
  }

  /**
   * One operation against the server: open a connection, call the tool,
   * parse the answer against `schema`, map it, close the connection.
   *
   * Most tools answer for one network and are asked for the configured
   * one (`scope` "network"); the few that describe the server as a whole
   * are asked without it.
   */
  private async run<S extends z.ZodType, T>(
    tool: string,
    args: Record<string, unknown>,
    schema: S,
    map: (data: z.output<S>) => T,
    scope: "network" | "server" = "network",
  ): Promise<Result<T>> {
    if (!this.health.configured) {
      return this.softFailure(
        "flare-mcp-bad-config",
        `FLARE_MCP_URL is not an http(s) URL: "${this.config.url}"`,
      );
    }
    if (this.health.pausedUntil !== null && this.now() < this.health.pausedUntil) {
      return {
        ok: false,
        error: err(
          "flare-mcp-paused",
          `Paused after repeated failures until ${new Date(this.health.pausedUntil).toISOString()}.`,
        ),
      };
    }

    // How long a 429 asked us to wait, read off the response itself.
    let retryAfterMs: number | undefined;
    const client = new Client({ name: CLIENT_NAME, version: CLIENT_VERSION });
    const transport = new StreamableHTTPClientTransport(new URL(this.config.url), {
      fetch: async (input, init) => {
        const response = await this.fetchWithDeadline(input, init);
        if (response.status === 429) {
          retryAfterMs = parseRetryAfter(response.headers.get("retry-after"));
        }
        return response;
      },
    });

    try {
      this.health.operations += 1;
      await client.connect(transport);
      const version = client.getServerVersion();
      if (version) this.health.server = { name: version.name, version: version.version };

      const input =
        scope === "network" ? { network: this.config.network, ...args } : args;
      const result = await client.callTool({ name: tool, arguments: input }, {
        timeout: this.config.timeoutMs,
      });

      // A tool that refuses (an unknown contract, feeds that do not exist)
      // answers isError with the reason as text. The server is fine; the
      // question was not answerable.
      if (result.isError) {
        const text = (result.content ?? [])
          .map((block) => ("text" in block ? block.text : ""))
          .join(" ")
          .slice(0, 300);
        return this.softFailure("flare-mcp-tool-error", `${tool}: ${text}`);
      }
      if (result.structuredContent === undefined) {
        return this.softFailure(
          "flare-mcp-bad-response",
          `${tool} returned no structured content.`,
        );
      }

      const data = schema.parse(result.structuredContent);
      // One server, several networks. Never accept an answer for another
      // one than was asked for.
      const answered = (data as { network?: string }).network;
      if (answered !== undefined && answered !== this.config.network) {
        return this.softFailure(
          "flare-mcp-bad-response",
          `${tool} answered for network "${answered}", expected "${this.config.network}".`,
        );
      }

      const value = map(data);
      this.health.consecutiveFailures = 0;
      this.health.pausedUntil = null;
      this.health.lastSuccessAt = this.now();
      return { ok: true, value };
    } catch (error) {
      // A schema mismatch is a change on the server's side, not an outage:
      // it is reported, and does not count towards the pause.
      if (error instanceof z.ZodError) {
        return this.softFailure(
          "flare-mcp-bad-response",
          `${tool}: unexpected shape — ${error.issues[0]?.path.join(".") ?? ""} ${error.issues[0]?.message ?? ""}`.trim(),
        );
      }
      const failure = classifyError(error, retryAfterMs);
      this.recordFailure(failure);
      return { ok: false, error: err(FAILURE_CODE[failure.kind], failure.message) };
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  /** `fetch` with the request deadline applied, handshake included. */
  private fetchWithDeadline(
    input: Parameters<typeof fetch>[0],
    init?: Parameters<typeof fetch>[1],
  ): Promise<Response> {
    const deadline = AbortSignal.timeout(this.config.timeoutMs);
    const signal = init?.signal ? AbortSignal.any([init.signal, deadline]) : deadline;
    return fetch(input, { ...init, signal });
  }

  /** A failure that says nothing about the server being up or down. */
  private softFailure<T>(code: string, message: string): Result<T> {
    this.health.lastError = { at: this.now(), code, message };
    return { ok: false, error: err(code, message) };
  }

  private recordFailure(failure: Classified): void {
    const now = this.now();
    this.health.lastError = { at: now, code: FAILURE_CODE[failure.kind], message: failure.message };

    if (failure.kind === "rate-limited") {
      const asked = failure.retryAfterMs ?? DEFAULT_RATE_LIMIT_PAUSE_MS;
      this.health.pausedUntil = now + Math.min(Math.max(asked, 1000), MAX_RATE_LIMIT_PAUSE_MS);
      return;
    }
    this.health.consecutiveFailures += 1;
    if (this.health.consecutiveFailures >= CIRCUIT_FAILURE_THRESHOLD) {
      this.health.pausedUntil = now + CIRCUIT_PAUSE_MS;
      console.warn(
        `[flare-mcp] ${this.health.consecutiveFailures} failures in a row — paused for ${CIRCUIT_PAUSE_MS / 1000}s (${failure.kind}).`,
      );
    }
  }
}

function isUsableUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Construction
// ---------------------------------------------------------------------------

/**
 * A client for the configuration given. The app uses the shared one from
 * `getFlareMcpClient()`; tests build their own against a local server.
 */
export function createFlareMcpClient(
  config: FlareMcpConfig,
  options: FlareMcpClientOptions = {},
): FlareMcpClient {
  return new HouseFlareMcpClient(config, options);
}

let shared: FlareMcpClient | null = null;

/** The app's client. Reads FLARE_MCP_* from the environment on first use. */
export function getFlareMcpClient(): FlareMcpClient {
  if (!shared) shared = createFlareMcpClient(loadFlareMcpConfig());
  return shared;
}
