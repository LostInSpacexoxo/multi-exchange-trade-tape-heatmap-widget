# multi-exchange-trade-tape-heatmap-widget

```sh
npm install multi-exchange-trade-tape-heatmap-widget
npx trade-tape serve
```

From GitHub (including before npm publication), use this install command instead.

```sh
npm install github:LostInSpacexoxo/multi-exchange-trade-tape-heatmap-widget
npx trade-tape serve
```

Open [the local dashboard](http://127.0.0.1:8787/) for a live heatmap of aggressive buying and selling across ten venues. The default market is BTC. Use Node.js 22.14+ and a modern browser. This package uses the Siebly SDKs for consistent signing, reconnect handling, and TypeScript types. This read-only integration uses public REST methods and reconnects the browser stream locally.

**Public data only.** Never supply credentials. There are no account, signing or order operations, analytics, telemetry or postinstall hooks. The Node process contacts public exchange endpoints when you request data. The browser only needs the widget server. Use a dedicated cookie-free origin. Keep the local server private since any origin can read its public feed.

## Command line

```sh
npx trade-tape snapshot --asset ETH --window 30s --buckets 20
npx trade-tape snapshot --format json
npx trade-tape snapshot --format ndjson
npx trade-tape watch --count 5 --interval 3000
npx trade-tape serve --asset BTC --port 8787
# In another terminal
npx trade-tape embed --origin http://127.0.0.1:8787 --theme light --window 1m
```

- `snapshot` prints a table by default. Buy, sell, delta and imbalance refer to the current bucket. CVD covers the visible history. JSON includes every bucket and venue error. NDJSON emits one complete matrix per line. A snapshot exits nonzero if every feed fails.
- `watch` emits NDJSON until interrupted or the optional count is reached. It merges successive polls. The default interval for watch and serve is 3,000 ms, configurable from 1,000 to 60,000.
- `serve` binds to `127.0.0.1`. Set one base asset per server. Asset names are 1–12 alphanumeric characters. Some symbols may be unavailable on individual venues.
- `embed` prints both snippets. Use an HTTP or HTTPS origin without a path, query, user information or fragment. A loopback URL points to the viewer's computer. For remote embeds, use a trusted HTTPS origin reachable by viewers and allowed by the host page's content security policy.

## Embed without a framework

Load the script from the proxy origin. It discovers the feed there, even on a different host page. Styles are scoped to the element's shadow root.

```html
<script defer src="http://127.0.0.1:8787/widget.js"
        crossorigin="anonymous" referrerpolicy="no-referrer"></script>
<trade-tape theme="dark" window="10s"></trade-tape>
```

Alternatively mount after the script loads. Removing the element stops its stream.

```html
<div id="flow"></div>
<script src="http://127.0.0.1:8787/widget.js"
        crossorigin="anonymous" referrerpolicy="no-referrer"></script>
<script>
  const tape = TradeTape.mount(document.querySelector("#flow"), {
    theme: "light", window: "30s"
  });
</script>
```

For an iframe, use the self-contained page directly.

```html
<iframe title="Trade tape" width="100%" height="920" style="border:0"
        referrerpolicy="no-referrer"
        src="http://127.0.0.1:8787/iframe?theme=dark&amp;window=10s"></iframe>
```

Pause updates to inspect a frame. Hover or focus a cell for totals and use left/right arrows to move along a row. Times are UTC. A failed venue shows Offline. Its previously seen trades continue to age out of the aggregate.

## Typed ESM and HTTP

```js
import { createServer } from "node:http";
import {
  fetchTrades, computeHeatmap, createTape, createHeatmapHandler
} from "multi-exchange-trade-tape-heatmap-widget";

const feeds = await fetchTrades("BTC");
const matrix = computeHeatmap(feeds, { windowMs: 10000, buckets: 30 });
console.log(matrix.aggregate.at(-1));

const tape = createTape({ fetcher: () => fetchTrades("ETH") });
await tape.poll(); // Repeat to accumulate more history
console.log(tape.read({ windowMs: 30000 }).rows[0]);

const handler = createHeatmapHandler({ asset: "BTC", intervalMs: 3000, rateLimit: 60 });
createServer(handler).listen(8788, "127.0.0.1");
```

`fetchTrades` returns a feed per venue with `venue`, `market`, `trades` and an optional sanitized `error`. Each trade has a venue-local string ID, Unix millisecond timestamp, taker side, price, base quantity and quote notional. Coinbase Exchange's maker side and Binance's buyer-maker flag are converted to aggressor side. A failed request or malformed trade invalidates that venue's poll.

```sh
curl 'http://127.0.0.1:8787/api/heatmap?window=30s&buckets=20'
curl -N 'http://127.0.0.1:8787/api/heatmap?window=10s&stream=1'
```

GET returns JSON or server-sent events with `stream=1` or `Accept: text/event-stream`. Each message carries the full matrix plus `asset`. HTTP and CLI windows are `10s` (default), `30s` and `1m`. The library also accepts integer windows of 1,000–60,000 ms. Bucket counts range from 1 to 120 and default to 30. The proxy shares in-flight requests and caches each poll for the interval. It polls on demand, permits 16 concurrent streams, and limits API requests to 60 per client IP per minute by default. Excess requests return 429. It accepts no request bodies, credential headers or unknown query options. Cross-origin reads are public and browser fetches omit credentials and referrers.

## Reading the numbers

- Buckets are aligned to the Unix epoch, inclusive at the start and exclusive at the end. The latest one is still forming. Each row has chronological `cells`. The `aggregate` array sums buys and sells across venues for each timestamp.
- Buy and sell are sums of price × base quantity by aggressor. Delta is buy minus sell. Signed imbalance is delta divided by total notional, or zero when empty. CVD starts at zero at the left edge and accumulates delta.
- Intensity is delta divided by the largest absolute venue-cell delta in view. Aggregate cells use their own peak. Both range from −1 to +1, with zero for empty or balanced cells. The display brightens smaller values using a square-root scale.
- These are samples from finite recent-trade lists. A new process starts with partial history. Busy markets can exceed a page between polls. Blank cells can indicate missing coverage. Rolling history merges trade IDs per venue and retains up to 20,000 prints per venue for at most two hours. Data stays in memory.
- USD and USDT notionals are added at face value without FX conversion. Hyperliquid contributes a perpetual market alongside spot markets. Numbers use floating-point arithmetic and are intended for visualization. This is not a complete execution record or financial advice.

## SDK sources

| Venue | BTC instrument | npm | GitHub |
| --- | --- | --- | --- |
| Gate.io | BTC_USDT | [gateio-api](https://www.npmjs.com/package/gateio-api) | [source](https://github.com/sieblyio/gateio-api) |
| KuCoin | BTC-USDT | [kucoin-api](https://www.npmjs.com/package/kucoin-api) | [source](https://github.com/sieblyio/kucoin-api) |
| Coinbase Exchange | BTC-USD | [coinbase-api](https://www.npmjs.com/package/coinbase-api) | [source](https://github.com/sieblyio/coinbase-api) |
| Hyperliquid | BTC perpetual | [@siebly/hyperliquid-api](https://www.npmjs.com/package/@siebly/hyperliquid-api) | [source](https://github.com/sieblyio/hyperliquid-api) |
| Kraken | XBTUSD | [@siebly/kraken-api](https://www.npmjs.com/package/@siebly/kraken-api) | [source](https://github.com/sieblyio/kraken-api) |
| HTX | btcusdt | [@siebly/htx-api](https://www.npmjs.com/package/@siebly/htx-api) | [source](https://github.com/sieblyio/htx-api) |
| Binance | BTCUSDT | [binance](https://www.npmjs.com/package/binance) | [source](https://github.com/sieblyio/binance) |
| Bybit | BTCUSDT | [bybit-api](https://www.npmjs.com/package/bybit-api) | [source](https://github.com/sieblyio/bybit-api) |
| OKX | BTC-USDT | [okx-api](https://www.npmjs.com/package/okx-api) | [source](https://github.com/sieblyio/okx-api) |
| Bitget | BTCUSDT | [bitget-api](https://www.npmjs.com/package/bitget-api) | [source](https://github.com/sieblyio/bitget-api) |

## Development

```sh
npm ci
npm run typecheck
npm run build
npm run lint
npm test
npm run verify:package
```

Offline tests route the actual SDK transports to loopback fixtures. Package verification requires tar and npm registry access. It scans the archive and checks an isolated CLI, ESM and strict TypeScript installation. The separate `npm run test:live` command fails unless explicitly enabled with `RUN_LIVE_TESTS=1`. Enabling it contacts all ten public markets, prints per-venue PASS/FAIL results and exits nonzero on any failure.

[MIT license](LICENSE)
