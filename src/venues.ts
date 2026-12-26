import { SpotClient as Htx } from "@siebly/htx-api";
import { RestClient as Hyperliquid } from "@siebly/hyperliquid-api";
import { SpotClient as Kraken } from "@siebly/kraken-api";
import { MainClient as Binance } from "binance";
import { RestClientV3 as Bitget } from "bitget-api";
import { RestClientV5 as Bybit } from "bybit-api";
import { CBExchangeClient as Coinbase } from "coinbase-api";
import { RestClient as Gate } from "gateio-api";
import { SpotClient as Kucoin } from "kucoin-api";
import { RestClient as Okx } from "okx-api";

export interface Trade {
  id: string;
  timestamp: number;
  side: "buy" | "sell";
  price: number;
  quantity: number;
  notional: number;
}
export interface Feed {
  venue: Venue;
  market: string;
  trades: Trade[];
  error?: string;
}

function trade(
  id: string | number,
  time: number | string,
  direction: string,
  px: string | number,
  size: string | number,
): Trade {
  const side = direction.toLowerCase();
  const price = Number(px),
    quantity = Number(size),
    timestamp = Math.floor(Number(time));
  const notional = price * quantity;
  if (
    (side !== "buy" && side !== "sell") ||
    !Number.isSafeInteger(timestamp) ||
    timestamp <= 0 ||
    !(price > 0 && quantity > 0 && notional > 0 && Number.isFinite(notional)) ||
    !String(id ?? "").trim()
  )
    throw new Error("Invalid trade");
  return { id: String(id), timestamp, side, price, quantity, notional };
}
const limit = 100;
const network = { timeout: 6000, maxRedirects: 0, maxContentLength: 4 * 1024 * 1024 };
const adapters = {
  gateio: async (market: string) => {
    const data = await new Gate({}, network).getSpotTrades({ currency_pair: market, limit });
    return data.map((t) =>
      trade(t.id, t.create_time_ms ?? Number(t.create_time) * 1000, t.side, t.price, t.amount),
    );
  },
  kucoin: async (symbol: string) => {
    const { data } = await new Kucoin({}, network).getTradeHistories({ symbol });
    return data.map((t) => trade(t.sequence, Number(t.time) / 1e6, t.side, t.price, t.size));
  },
  coinbase: async (market: string) => {
    // Exchange reports the resting order's side.
    const data: { trade_id: number; time: string; side: string; price: string; size: string }[] =
      await new Coinbase({}, network).getProductTrades({ product_id: market, limit });
    return data.map((t) =>
      trade(
        t.trade_id,
        Date.parse(t.time),
        t.side === "buy" ? "sell" : t.side === "sell" ? "buy" : "",
        t.price,
        t.size,
      ),
    );
  },
  hyperliquid: async (coin: string) => {
    const data = await new Hyperliquid({}, network).getRecentTrades({ coin });
    return data.map((t) =>
      trade(t.tid, t.time, t.side === "B" ? "buy" : t.side === "A" ? "sell" : "", t.px, t.sz),
    );
  },
  kraken: async (pair: string) => {
    const { result } = await new Kraken({}, network).getRecentTrades({ pair, count: limit });
    const data = Object.values(result).find((v) => typeof v !== "string");
    if (!Array.isArray(data)) throw new Error("No trade list");
    return data.map(([px, size, time, side, , , id]) =>
      trade(id, time * 1000, side === "b" ? "buy" : side === "s" ? "sell" : "", px, size),
    );
  },
  htx: async (symbol: string) => {
    const { data } = await new Htx({}, network).getHistoryTrades({ symbol, size: limit });
    return data.flatMap((group) =>
      group.data.map((t) => trade(t["trade-id"], t.ts, t.direction, t.price, t.amount)),
    );
  },
  binance: async (symbol: string) => {
    const data = await new Binance({}, network).getRecentTrades({ symbol, limit });
    return data.map((t) =>
      trade(
        t.id,
        t.time,
        t.isBuyerMaker === true ? "sell" : t.isBuyerMaker === false ? "buy" : "",
        t.price,
        t.qty,
      ),
    );
  },
  bybit: async (symbol: string) => {
    const { result, retCode } = await new Bybit({}, network).getPublicTradingHistory({
      category: "spot",
      symbol,
      limit: 60,
    });
    if (retCode !== 0) throw new Error("Exchange error");
    return result.list.map((t) => trade(t.execId, t.time, t.side, t.price, t.size));
  },
  okx: async (instId: string) => {
    const data = await new Okx({}, network).getTrades({ instId, limit });
    return data.map((t) => trade(t.tradeId, t.ts, t.side, t.px, t.sz));
  },
  bitget: async (symbol: string) => {
    const { data } = await new Bitget({}, network).getFills({
      category: "SPOT",
      symbol,
      limit: String(limit),
    });
    return data.map((t) => trade(t.execId, t.ts, t.side, t.price, t.size));
  },
};

export type Venue = keyof typeof adapters;
export const venues = Object.freeze(Object.keys(adapters) as Venue[]);
export function assetName(value: string) {
  if (!/^[A-Za-z0-9]{1,12}$/.test(value)) throw new Error("Expected a base asset such as BTC");
  return value.toUpperCase();
}
export async function fetchTrades(asset = "BTC"): Promise<Feed[]> {
  const base = assetName(asset);
  const markets: Record<Venue, string> = {
    gateio: `${base}_USDT`,
    kucoin: `${base}-USDT`,
    coinbase: `${base}-USD`,
    hyperliquid: base,
    kraken: `${base === "BTC" ? "XBT" : base}USD`,
    htx: `${base}USDT`.toLowerCase(),
    binance: `${base}USDT`,
    bybit: `${base}USDT`,
    okx: `${base}-USDT`,
    bitget: `${base}USDT`,
  };
  return Promise.all(
    venues.map(async (venue) => {
      const market = markets[venue];
      try {
        const trades = await adapters[venue](market);
        return { venue, market, trades };
      } catch {
        // SDK errors can include the entire request configuration.
        return { venue, market, trades: [], error: "Public trades unavailable" };
      }
    }),
  );
}
