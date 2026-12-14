import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/**
 * A stand-in for Flare's MCP server, for the tests.
 *
 * It speaks just enough of Streamable HTTP for the real client library:
 * a handshake, tool calls, JSON answers. The tests never touch the
 * network. Answers are shaped like the ones the hosted server gave when
 * this was written (flare-mcp 1.0.8), including its habit of answering
 * an unanswerable question with `isError` and a sentence.
 */

/** One JSON-RPC message as it arrives at the server. */
export interface ReceivedMessage {
  jsonrpc?: string;
  id?: number | string | null;
  method?: string;
  params?: unknown;
}

/** A text-only tool result: what a refusal looks like, with `isError` set. */
export class ToolText {
  constructor(
    readonly text: string,
    readonly isError = false,
  ) {}
}

/** A tool-call responder: a value is the structured result. */
export type ToolResponder = (
  args: Record<string, unknown>,
) => unknown | ToolText | Promise<unknown | ToolText>;

export interface RawResponse {
  status: number;
  headers?: Record<string, string>;
  /** Wait this long before answering. */
  delayMs?: number;
  /** How many matching requests to answer this way. Default 1. */
  times?: number;
}

export interface FakeFlareHandle {
  url: string;
  /** Every JSON-RPC message received, in order. */
  readonly messages: ReceivedMessage[];
  /** Tool calls received, as `(tool, args)` pairs. */
  readonly toolCalls: Array<{ tool: string; args: Record<string, unknown> }>;
  /** HTTP requests received, whatever became of them. */
  httpRequests: number;
  /** Answer `tool` with `responder` instead of the built-in answer. */
  answerWith(tool: string, responder: ToolResponder): void;
  /**
   * Answer requests matching `which` at the HTTP level — a rate limit, a
   * server error, a slow response — instead of speaking MCP.
   */
  respondWith(which: (message: ReceivedMessage) => boolean, response: RawResponse): void;
  close(): Promise<void>;
}

export interface FakeFlareOptions {
  /** Feed name → USD price as a decimal string. */
  feeds?: Record<string, string>;
  /** Unix seconds to stamp on feed answers. */
  timestamp?: string;
  /** Text the server sends with its handshake. */
  instructions?: string;
}

export const FAKE_FTSO_V2 = "0x7bde3df0624114edb3a67dfe6753e62f4e7c1d20";

/** A bytes21 id for a feed name, built the way the real one is. */
export function fakeFeedId(name: string): string {
  return "0x01" + Buffer.from(name, "ascii").toString("hex").padEnd(40, "0");
}

/** What the built-in answers come back as: data, text, or no such tool. */
type ToolAnswer =
  | { kind: "data"; data: unknown }
  | { kind: "text"; text: string; isError: boolean }
  | { kind: "unknown-tool"; tool: string };

const data = (value: unknown): ToolAnswer => ({ kind: "data", data: value });
const refused = (text: string): ToolAnswer => ({ kind: "text", text, isError: true });

/** Wrap an answer the way a real MCP tool result travels. */
function callToolResult(answer: ToolAnswer): { result: unknown } | { error: unknown } {
  if (answer.kind === "unknown-tool") {
    return { error: { code: -32602, message: `Tool ${answer.tool} not found` } };
  }
  if (answer.kind === "text") {
    const result: Record<string, unknown> = { content: [{ type: "text", text: answer.text }] };
    if (answer.isError) result.isError = true;
    return { result };
  }
  return {
    result: {
      content: [{ type: "text", text: JSON.stringify(answer.data) }],
      structuredContent: answer.data,
    },
  };
}

export async function startFakeFlareMcp(
  options: FakeFlareOptions = {},
): Promise<FakeFlareHandle> {
  const feedList = Object.keys(options.feeds ?? {}).map((name, index) => ({
    feedId: fakeFeedId(name),
    name,
    category: "crypto",
    index,
  }));
  const responders = new Map<string, ToolResponder>();
  const raw = new Map<(m: ReceivedMessage) => boolean, { response: RawResponse; left: number }>();

  const builtInAnswer = async (
    tool: string,
    args: Record<string, unknown>,
  ): Promise<ToolAnswer> => {
    const custom = responders.get(tool);
    if (custom) {
      const answered = await custom(args);
      if (answered instanceof ToolText) {
        return { kind: "text", text: answered.text, isError: answered.isError };
      }
      return data(answered);
    }
    const network = typeof args.network === "string" ? args.network : "flare";

    switch (tool) {
      case "ftso_list_feeds":
        return data({ network, count: feedList.length, feeds: feedList });
      case "ftso_get_feeds": {
        const asked = Array.isArray(args.feeds) ? (args.feeds as string[]) : [];
        const known = asked.filter((name) => options.feeds?.[name] !== undefined);
        const unknown = asked.filter((name) => options.feeds?.[name] === undefined);
        // Asking only for feeds the network lacks is an error, not an empty list.
        if (known.length === 0) {
          return refused(`Error: Not a block-latency feed on ${network}: ${unknown.join(", ")}`);
        }
        return data({
          network,
          timestamp: options.timestamp ?? "1797254464",
          time: "2026-12-14T13:21:04.000Z",
          ageSeconds: 1,
          feeds: known.map((name) => ({
            name,
            feedId: fakeFeedId(name),
            value: String(Math.round(Number(options.feeds?.[name]) * 1e8)),
            decimals: 8,
            price: options.feeds?.[name],
          })),
          unknownFeeds: unknown.map((name) => ({ name, feedId: fakeFeedId(name) })),
        });
      }
      case "chain_get_status":
        return data({
          network,
          healthy: true,
          chainId: network === "flare" ? 14 : 114,
          syncing: false,
          rpcLatencyMs: 50,
          avgBlockTimeSeconds: 1.03,
          latestBlock: {
            number: "76829235",
            timestamp: "2026-12-14T13:21:19.000Z",
            ageSeconds: 2,
          },
          flareSystemsProtocol: { votingRoundId: 1542494, rewardEpochId: 459 },
        });
      case "network_get_info":
        return data({
          networks: [
            {
              network: "flare",
              chainId: 14,
              chainName: "Flare Mainnet",
              nativeCurrency: "FLR",
              testnet: false,
            },
            {
              network: "coston2",
              chainId: 114,
              chainName: "Flare Testnet Coston2",
              nativeCurrency: "C2FLR",
              testnet: true,
            },
          ],
        });
      case "registry_get_contract_address":
        if (args.name === "FtsoV2") return data({ network, name: "FtsoV2", address: FAKE_FTSO_V2 });
        return refused(`Error: Contract "${String(args.name)}" is not registered.`);
      default:
        return { kind: "unknown-tool", tool };
    }
  };

  const answer = async (
    message: ReceivedMessage,
  ): Promise<{ result?: unknown; error?: unknown }> => {
    const params = (message.params ?? {}) as Record<string, unknown>;
    switch (message.method) {
      case "initialize":
        return {
          result: {
            protocolVersion: params.protocolVersion ?? "2025-06-18",
            capabilities: { tools: {} },
            serverInfo: { name: "fake-flare-mcp", title: "Flare Network", version: "0.0.0" },
            instructions: options.instructions ?? "You are talking to a stand-in for Flare's MCP server.",
          },
        };
      case "tools/list":
        return {
          result: {
            tools: [
              {
                name: "ftso_get_feeds",
                description: "Read current FTSO feed values",
                inputSchema: { type: "object" },
              },
              {
                name: "chain_get_status",
                description: "Health and status of a Flare network",
                inputSchema: { type: "object" },
              },
            ],
          },
        };
      case "tools/call": {
        const tool = String(params.name);
        const args = (params.arguments ?? {}) as Record<string, unknown>;
        handle.toolCalls.push({ tool, args });
        return callToolResult(await builtInAnswer(tool, args));
      }
      case "ping":
        return { result: {} };
      default:
        return { error: { code: -32601, message: `Method not found: ${String(message.method)}` } };
    }
  };

  function readBody(req: IncomingMessage): Promise<string> {
    return new Promise((resolve) => {
      let body = "";
      req.setEncoding("utf8");
      req.on("data", (chunk) => {
        body += chunk;
      });
      req.on("end", () => resolve(body));
    });
  }

  function reply(res: ServerResponse, status: number, body?: string, headers?: Record<string, string>) {
    if (body === undefined) {
      res.writeHead(status, headers).end();
      return;
    }
    res.writeHead(status, { "content-type": "application/json", ...headers });
    res.end(body);
  }

  let server: Server;
  let closed = false;
  const handle: FakeFlareHandle = {
    url: "",
    messages: [],
    toolCalls: [],
    httpRequests: 0,
    answerWith(tool, responder) {
      responders.set(tool, responder);
    },
    respondWith(which, response) {
      raw.set(which, { response, left: response.times ?? 1 });
    },
    close() {
      if (closed) return Promise.resolve();
      closed = true;
      return new Promise((resolve) => {
        // Order matters: stop listening first, then drop the connections
        // the client is keeping open, so the close completes at once.
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };

  server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    handle.httpRequests += 1;
    // Like the real server: only POST is spoken here.
    if (req.method !== "POST") {
      reply(res, 405);
      return;
    }

    let messages: ReceivedMessage[];
    try {
      const parsed: unknown = JSON.parse(await readBody(req));
      messages = Array.isArray(parsed) ? (parsed as ReceivedMessage[]) : [parsed as ReceivedMessage];
    } catch {
      reply(res, 400);
      return;
    }

    for (const message of messages) {
      handle.messages.push(message);
      if (message.id === undefined || message.id === null) continue; // a notification

      const override = [...raw].find(([which]) => which(message));
      if (override) {
        const [which, { response, left }] = override;
        if (left <= 1) raw.delete(which);
        else raw.set(which, { response, left: left - 1 });
        if (response.delayMs) {
          await new Promise((resolve) => setTimeout(resolve, response.delayMs));
        }
        reply(res, response.status, undefined, response.headers);
        return;
      }
      const payload = await answer(message);
      reply(res, 200, JSON.stringify({ jsonrpc: "2.0", id: message.id, ...payload }));
      return; // one request per message; the client never sends two
    }
    // Nothing to answer: a notification, acknowledged and forgotten.
    reply(res, 202);
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  handle.url = `http://127.0.0.1:${port}/mcp`;
  return handle;
}
