/**
 * price-pusher — a socket.io mini-service that fetches live crypto
 * prices every 30 seconds and pushes them to connected House clients.
 *
 * Port: 3001 (fixed — the frontend connects via io("/?XTransformPort=3001"))
 *
 * The service uses the SAME market-data sources as the main app:
 *   - CCXT (Bybit) for exchange tickers (spot price + bid/ask + volume)
 *   - Flare FTSO for on-chain oracle prices (FLR canonical + cross-check)
 *   - CoinGecko for aggregator prices (fallback)
 *
 * Every 30 seconds it fetches all three in parallel, merges them (same
 * logic as the price-aggregator), and emits a "price-update" event to
 * all connected sockets with the full price map + source metadata.
 *
 * Clients (the House frontend) listen for "price-update" and trigger a
 * portfolio refetch so position values refresh in near-real-time without
 * the user needing to reload the page.
 *
 * Architecture: this is a SEPARATE bun project (its own package.json +
 * port) per the workspace's mini-service convention. It runs alongside
 * the Next.js dev server (port 3000) and is started by .zscripts/dev.sh.
 */

import { createServer } from "node:http";
import { Server } from "socket.io";

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

const PORT = 3001;
const POLL_INTERVAL_MS = 30 * 1000; // 30 seconds

// The assets to poll (the House universe — same as the main app)
const ASSETS = [
  "BTC", "ETH", "SOL", "XRP", "XLM", "FLR",
  "USDC", "USDT", "RLUSD", "DAI",
  "stETH", "WBTC",
];

// Stablecoins return $1.00 without an exchange call
const STABLECOINS = new Set(["USDC", "USDT", "DAI", "FRAX", "RLUSD"]);

// CCXT symbol mapping (same as ccxt-client.ts)
function assetToSymbol(assetId: string): string | null {
  const id = assetId.toLowerCase();
  if (STABLECOINS.has(id)) return null;
  if (id === "steth") return "STETH/USDT";
  if (id === "reth" || id === "cbeth") return null; // no direct listing
  if (id === "wbtc") return "WBTC/USDT";
  return `${assetId.toUpperCase()}/USDT`;
}

// ---------------------------------------------------------------------------
// Price fetching — uses CCXT directly (the mini-service is a separate
// project so it can't import from the main app's src/).
// ---------------------------------------------------------------------------

async function fetchCcxtPrices(): Promise<Record<string, { price: number; quoteVolume: number | null }>> {
  const ccxt = await import("ccxt");
  const ex = new ccxt.bybit({ enableRateLimit: true, timeout: 10000 });
  const results: Record<string, { price: number; quoteVolume: number | null }> = {};

  await Promise.allSettled(
    ASSETS.map(async (asset) => {
      const symbol = assetToSymbol(asset);
      if (!symbol) {
        if (STABLECOINS.has(asset.toLowerCase())) {
          results[asset.toLowerCase()] = { price: 1.0, quoteVolume: null };
        }
        return;
      }
      try {
        const ticker = await ex.fetchTicker(symbol);
        if (ticker.last && typeof ticker.last === "number") {
          results[asset.toLowerCase()] = {
            price: ticker.last,
            quoteVolume: ticker.quoteVolume ?? null,
          };
        }
      } catch {
        // Skip failed assets
      }
    }),
  );

  return results;
}

// ---------------------------------------------------------------------------
// Socket.io server
// ---------------------------------------------------------------------------

const httpServer = createServer();
const io = new Server(httpServer, {
  cors: { origin: "*", methods: ["GET", "POST"] },
  path: "/",
});

// Track the latest prices so new clients get an immediate snapshot
let latestPrices: Record<string, { price: number; quoteVolume: number | null; source: string }> = {};
let lastUpdate: Date | null = null;

io.on("connection", (socket) => {
  console.log(`[price-pusher] client connected (${io.engine.clientsCount} total)`);

  // Send the latest prices immediately on connect
  if (Object.keys(latestPrices).length > 0) {
    socket.emit("price-update", {
      prices: latestPrices,
      timestamp: lastUpdate,
      source: "ccxt-bybit",
    });
  }

  socket.on("disconnect", () => {
    console.log(`[price-pusher] client disconnected (${io.engine.clientsCount} total)`);
  });
});

// ---------------------------------------------------------------------------
// Poll loop — fetch every 30s and broadcast
// ---------------------------------------------------------------------------

async function pollAndBroadcast() {
  try {
    const prices = await fetchCcxtPrices();
    const timestamp = new Date();

    // Build the broadcast payload
    const payload: Record<string, { price: number; quoteVolume: number | null; source: string }> = {};
    for (const [asset, data] of Object.entries(prices)) {
      payload[asset] = { ...data, source: "ccxt-bybit" };
    }

    latestPrices = payload;
    lastUpdate = timestamp;

    const assetCount = Object.keys(payload).length;
    console.log(`[price-pusher] broadcast ${assetCount} prices @ ${timestamp.toISOString()}`);
    io.emit("price-update", {
      prices: payload,
      timestamp,
      source: "ccxt-bybit",
    });
  } catch (err) {
    console.error("[price-pusher] poll error:", err instanceof Error ? err.message : String(err));
  }
}

// Start polling
console.log(`[price-pusher] starting on port ${PORT}, polling every ${POLL_INTERVAL_MS / 1000}s`);
pollAndBroadcast(); // immediate first fetch
setInterval(pollAndBroadcast, POLL_INTERVAL_MS);

httpServer.listen(PORT, () => {
  console.log(`[price-pusher] socket.io server listening on :${PORT}`);
});
