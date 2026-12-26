#!/usr/bin/env node
import { once } from "node:events";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";
import { parseArgs } from "node:util";
import { bounded, createTape, type Heatmap } from "./heatmap.js";
import { createHeatmapHandler, parseWindow } from "./server.js";
import { assetName, fetchTrades } from "./venues.js";

const help = `trade-tape — public cross-venue volume delta
  snapshot [--asset BTC] [--window 10s|30s|1m] [--buckets 30] [--format table|json|ndjson]
  watch    [--asset BTC] [--window 10s|30s|1m] [--buckets 30] [--interval 3000] [--count N]
  serve    [--asset BTC] [--port 8787] [--interval 3000]
  embed    [--origin http://127.0.0.1:8787] [--theme dark|light] [--window 10s|30s|1m]

Intervals in milliseconds. Use public markets only. No credentials supported.`;

function table(matrix: Heatmap) {
  const { rows, aggregate } = matrix;
  const header = ["Venue", "Market", "Buy", "Sell", "Delta", "CVD", "Imbalance"];
  const lines = [...rows, { venue: "Total", market: "", cells: aggregate, error: undefined }].map(
    ({ venue, market, error, cells }) => {
      const c = cells.at(-1);
      if (!c) throw new Error();
      return [
        venue,
        market,
        ...(error
          ? ["unavailable"]
          : [
              ...[c.buy, c.sell, c.delta, c.cvd].map((n) => n.toFixed(2)),
              `${(c.imbalance * 100).toFixed(1)}%`,
            ]),
      ];
    },
  );
  return [header, ...lines]
    .map((row) => row.map((v, i) => (i < 2 ? v.padEnd(14) : v.padStart(15))).join(" "))
    .join("\n");
}

function embed(origin: string, theme: string, window: string) {
  const url = new URL(origin);
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/" ||
    !["light", "dark"].includes(theme)
  )
    throw new Error();
  console.log(`<script defer src="${url.origin}/widget.js" crossorigin="anonymous" referrerpolicy="no-referrer"></script>
<trade-tape theme="${theme}" window="${window}"></trade-tape>

<iframe title="Trade tape" src="${url.origin}/iframe?theme=${theme}&amp;window=${window}" width="100%" height="920" style="border:0" referrerpolicy="no-referrer"></iframe>`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);
  if (
    !command ||
    command === "help" ||
    command === "--help" ||
    command === "-h" ||
    args.includes("--help")
  )
    return console.log(help);
  const fields = new Map([
    ["snapshot", ["asset", "window", "buckets", "format"]],
    ["watch", ["asset", "window", "buckets", "interval", "count"]],
    ["serve", ["asset", "port", "interval"]],
    ["embed", ["origin", "theme", "window"]],
  ]).get(command);
  if (!fields) throw new Error();
  const { values } = parseArgs({
    args,
    options: Object.fromEntries(fields.map((k) => [k, { type: "string" as const }])),
  });
  const asset = assetName(values.asset ?? "BTC");
  const window = values.window ?? "10s";
  const windowMs = parseWindow(window);
  const buckets = bounded(Number(values.buckets ?? 30), 1, 120);
  const intervalMs = bounded(Number(values.interval ?? 3000), 1000, 60000);
  if (command === "embed")
    return embed(values.origin ?? "http://127.0.0.1:8787", values.theme ?? "dark", window);
  if (command === "serve") {
    const port = bounded(Number(values.port ?? 8787), 0, 65535);
    const server = createServer(createHeatmapHandler({ asset, intervalMs }));
    server.listen(port, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    if (address && typeof address === "object") console.log(`http://127.0.0.1:${address.port}`);
    return;
  }
  const watch = command === "watch";
  const count =
    values.count === undefined
      ? watch
        ? Infinity
        : 1
      : bounded(Number(values.count), 1, Number.MAX_SAFE_INTEGER);
  const format = values.format ?? (watch ? "ndjson" : "table");
  if (!["table", "json", "ndjson"].includes(format)) throw new Error();
  const tape = createTape({ fetcher: () => fetchTrades(asset) });
  for (let i = 0; i < count; i++) {
    if (i) await delay(intervalMs);
    await tape.poll();
    const result = { asset, ...tape.read({ windowMs, buckets }) };
    const text =
      format === "table" ? table(result) : JSON.stringify(result, null, format === "json" ? 2 : 0);
    if (!process.stdout.write(`${text}\n`)) await once(process.stdout, "drain");
    if (!watch && result.rows.every((row) => row.error)) process.exitCode = 1;
  }
}
main().catch(() => {
  console.error(
    "Could not run command. Check options and port availability. See trade-tape --help.",
  );
  process.exitCode = 1;
});
