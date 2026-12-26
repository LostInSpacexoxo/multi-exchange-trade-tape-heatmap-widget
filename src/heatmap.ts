import { type Feed, fetchTrades, type Trade, type Venue } from "./venues.js";

export interface WindowOptions {
  windowMs?: number;
  buckets?: number;
  now?: number;
}
export interface Cell {
  start: number;
  buy: number;
  sell: number;
  delta: number;
  imbalance: number;
  cvd: number;
  intensity: number;
}
export interface Heatmap {
  now: number;
  windowMs: number;
  rows: (Omit<Feed, "trades"> & { cells: Cell[] })[];
  aggregate: Cell[];
}
export function bounded(value: number, min: number, max: number): number {
  if (!Number.isSafeInteger(value) || value < min || value > max)
    throw new RangeError(`Expected an integer in [${min}, ${max}]`);
  return value;
}

export function computeHeatmap(
  feeds: readonly Feed[],
  { windowMs = 10000, buckets = 30, now = Date.now() }: WindowOptions = {},
): Heatmap {
  bounded(windowMs, 1000, 60000);
  bounded(buckets, 1, 120);
  bounded(now, 0, Number.MAX_SAFE_INTEGER);
  const first = now - (now % windowMs) - (buckets - 1) * windowMs;
  const empty = () =>
    Array.from(
      { length: buckets },
      (_, i): Cell => ({
        start: first + i * windowMs,
        buy: 0,
        sell: 0,
        delta: 0,
        imbalance: 0,
        cvd: 0,
        intensity: 0,
      }),
    );
  const aggregate = empty();
  const rows = feeds.map(({ trades, ...info }) => {
    const cells = empty();
    for (const { timestamp, side, notional } of trades) {
      const cell = cells[Math.floor((timestamp - first) / windowMs)];
      if (
        cell &&
        timestamp <= now &&
        (side === "buy" || side === "sell") &&
        Number.isFinite(notional) &&
        notional > 0
      )
        cell[side] += notional;
    }
    cells.forEach(({ buy, sell }, i) => {
      const total = aggregate[i];
      if (total) {
        total.buy += buy;
        total.sell += sell;
      }
    });
    return { ...info, cells };
  });
  function finalize(series: Cell[][]) {
    let peak = 0;
    for (const cells of series) {
      let cvd = 0;
      for (const c of cells) {
        c.delta = c.buy - c.sell;
        cvd += c.delta;
        c.cvd = cvd;
        c.imbalance = c.delta / (c.buy + c.sell || 1);
        peak = Math.max(peak, Math.abs(c.delta));
      }
    }
    for (const cells of series) for (const c of cells) c.intensity = c.delta / (peak || 1);
  }
  finalize(rows.map((r) => r.cells));
  finalize([aggregate]);
  return { now, windowMs, rows, aggregate };
}

export type Fetcher = () => Promise<Feed[]>;
export function createTape({
  fetcher = () => fetchTrades(),
  clock = Date.now,
}: {
  fetcher?: Fetcher;
  clock?: () => number;
} = {}) {
  const history = new Map<Venue, Map<string, Trade>>();
  let latest: Feed[] = [];
  let asOf = clock();
  async function poll() {
    const feeds = await fetcher();
    asOf = clock();
    latest = feeds.map((feed) => {
      const trades = history.get(feed.venue) ?? new Map<string, Trade>();
      for (const trade of feed.trades) trades.set(trade.id, trade);
      // Bound memory even on high-throughput markets. Keep the newest prints.
      const recent = [...trades.values()]
        .filter((t) => t.timestamp >= asOf - 120 * 60000)
        .sort((a, b) => a.timestamp - b.timestamp)
        .slice(-20000);
      history.set(feed.venue, new Map(recent.map((t) => [t.id, t])));
      return { ...feed, trades: recent };
    });
  }
  return {
    poll,
    read: (options: WindowOptions = {}) => computeHeatmap(latest, { now: asOf, ...options }),
  };
}
