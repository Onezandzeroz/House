"use client";

import * as React from "react";

/**
 * useRealtimePrices — a React hook that connects to the price-pusher
 * WebSocket mini-service and triggers a callback whenever new prices
 * are pushed (every 30 seconds).
 *
 * Connection: io("/?XTransformPort=3001") — the Caddy gateway forwards
 * the WebSocket to the price-pusher mini-service on port 3001.
 *
 * Uses eval("require") to load socket.io-client so the app doesn't
 * crash if the package isn't installed. Webpack's static analyzer
 * can't see through eval(), so it won't try to resolve the module at
 * build time. When socket.io-client is missing, the hook silently
 * degrades to "not connected" and the app works normally without
 * real-time updates.
 */

export interface RealtimePriceState {
  connected: boolean;
  lastUpdate: Date | null;
  prices: Record<string, number>;
}

const dynamicRequire: any = (typeof window !== "undefined" && typeof eval !== "undefined")
  ? eval("typeof require !== 'undefined' ? require : null")
  : null;

export function useRealtimePrices(
  onUpdate?: (prices: Record<string, number>) => void,
): RealtimePriceState {
  const [state, setState] = React.useState<RealtimePriceState>({
    connected: false,
    lastUpdate: null,
    prices: {},
  });

  const debounceRef = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestPricesRef = React.useRef<Record<string, number>>({});
  const onUpdateRef = React.useRef(onUpdate);

  React.useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  React.useEffect(() => {
    let socket: any = null;
    let cancelled = false;

    // Try to load socket.io-client at runtime via eval("require")
    // This hides the dependency from webpack's static analyzer
    let ioFn: ((url: string, opts: Record<string, unknown>) => unknown) | null = null;
    try {
      if (dynamicRequire) {
        const mod = dynamicRequire("socket.io-client");
        ioFn = mod?.io ?? mod?.default ?? null;
      }
    } catch {
      // socket.io-client not installed — silently degrade
    }

    if (!ioFn || cancelled) return;

    try {
      socket = ioFn("/?XTransformPort=3001", {
        transports: ["websocket"],
        reconnection: true,
        reconnectionDelay: 2000,
        reconnectionAttempts: Infinity,
      });

      socket.on("connect", () => {
        setState((prev) => ({ ...prev, connected: true }));
      });

      socket.on("disconnect", () => {
        setState((prev) => ({ ...prev, connected: false }));
      });

      socket.on("price-update", (data: {
        prices: Record<string, { price: number; quoteVolume: number | null; source: string }>;
        timestamp: string;
      }) => {
        const prices: Record<string, number> = {};
        for (const [asset, info] of Object.entries(data.prices)) {
          prices[asset] = info.price;
        }

        latestPricesRef.current = prices;

        setState((prev) => ({
          ...prev,
          lastUpdate: new Date(data.timestamp),
          prices,
        }));

        if (onUpdateRef.current) {
          if (debounceRef.current) clearTimeout(debounceRef.current);
          debounceRef.current = setTimeout(() => {
            onUpdateRef.current?.(latestPricesRef.current);
          }, 300);
        }
      });
    } catch {
      // Connection failed — silently degrade
    }

    return () => {
      cancelled = true;
      if (socket) {
        try {
          socket.disconnect();
        } catch {
          // ignore
        }
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, []);

  return state;
}
