import { readFileSync } from "node:fs";
import type { RequestListener, ServerResponse } from "node:http";
import { bounded, createTape, type Fetcher } from "./heatmap.js";
import { assetName, fetchTrades } from "./venues.js";

export interface ServerOptions {
  asset?: string;
  intervalMs?: number;
  rateLimit?: number;
  fetcher?: Fetcher;
}
export function parseWindow(value = "10s") {
  switch (value) {
    case "10s":
      return 10000;
    case "30s":
      return 30000;
    case "1m":
      return 60000;
    default:
      throw new Error("Expected 10s, 30s or 1m");
  }
}

function page(theme: string, window: string, iframe: boolean) {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Trade Tape · Cross-venue flow</title>
<style>body{margin:0;background:${theme === "light" ? "#f3f5fa" : "#0b0e14"}}
main{max-width:${iframe ? "none" : "1220px"};margin:auto;padding:${iframe ? "0" : "clamp(10px,4vw,54px)"}}
</style><script defer src="/widget.js"></script></head>
<body><main><trade-tape theme="${theme}" window="${window}"></trade-tape></main></body></html>`;
}

function respond(res: ServerResponse, status: number, text: string, type = "text/plain") {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8` });
  res.end(text);
}

export function createHeatmapHandler(options: ServerOptions = {}): RequestListener {
  const allowedOptions = ["asset", "intervalMs", "rateLimit", "fetcher"];
  if (Object.keys(options).some((key) => !allowedOptions.includes(key)))
    throw new TypeError("Unsupported proxy option");
  const { asset = "BTC", intervalMs = 3000, rateLimit = 60, fetcher } = options;
  const base = assetName(asset);
  bounded(intervalMs, 1000, 60000);
  bounded(rateLimit, 1, 10000);
  const tape = createTape({ fetcher: fetcher ?? (() => fetchTrades(base)) });
  const widget = readFileSync(new URL("./widget.js", import.meta.url), "utf8");
  // Share the serialized matrix as well as the SDK poll between matching clients.
  const frames = new Map<string, string>();
  let pending: Promise<void> | undefined;
  let expires = 0;
  let streams = 0;
  const counts = new Map<string, number>();
  let reset = Date.now() + 60000;
  function refresh() {
    if (!pending || Date.now() >= expires) {
      frames.clear();
      expires = Infinity;
      pending = tape.poll().finally(() => {
        expires = Date.now() + intervalMs;
      });
    }
    return pending;
  }
  return (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Referrer-Policy", "no-referrer");
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader(
      "Content-Security-Policy",
      "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'",
    );
    if (req.method !== "GET" && req.method !== "OPTIONS") return respond(res, 405, "GET only");
    if (
      Object.keys(req.headers).some((key) =>
        /auth|cookie|key|token|secret|signature|passphrase|password|credential|transfer-encoding|content-length/i.test(
          key,
        ),
      )
    )
      return respond(res, 400, "Public requests only");
    let url: URL;
    try {
      if (!req.url?.startsWith("/") || req.url.startsWith("//")) throw new Error();
      url = new URL(req.url, "http://localhost");
      if (url.origin !== "http://localhost" || url.username || url.password || url.hash)
        throw new Error();
    } catch {
      return respond(res, 400, "Bad URL");
    }
    const { pathname, searchParams: q } = url;
    const api = pathname === "/api/heatmap";
    const script = pathname === "/widget.js";
    if (!api && !script && pathname !== "/" && pathname !== "/iframe")
      return respond(res, 404, "Not found");
    const allowed = script ? [] : api ? ["window", "buckets", "stream"] : ["theme", "window"];
    const theme = q.get("theme") ?? "dark";
    const window = q.get("window") ?? "10s";
    const buckets = Number(q.get("buckets") ?? 30);
    let windowMs: number;
    try {
      for (const name of q.keys())
        if (!allowed.includes(name) || q.getAll(name).length !== 1) throw new Error();
      if (!["light", "dark"].includes(theme) || !["0", "1"].includes(q.get("stream") ?? "0"))
        throw new Error();
      if (!/^[1-9]\d{0,2}$/.test(q.get("buckets") ?? "30")) throw new Error();
      windowMs = parseWindow(window);
      bounded(buckets, 1, 120);
    } catch {
      return respond(res, 400, "Invalid options");
    }
    if (req.method === "OPTIONS") return respond(res, 204, "");
    if (script) return respond(res, 200, widget, "text/javascript");
    if (!api) return respond(res, 200, page(theme, window, pathname === "/iframe"), "text/html");

    const ip = req.socket.remoteAddress ?? "unknown";
    if (Date.now() >= reset) {
      counts.clear();
      reset = Date.now() + 60000;
    }
    const count = counts.get(ip) ?? 0;
    const stream = q.get("stream") === "1" || req.headers.accept?.includes("text/event-stream");
    if (count >= rateLimit || (!count && counts.size >= 4096) || (stream && streams >= 16)) {
      res.setHeader("Retry-After", Math.max(1, Math.ceil((reset - Date.now()) / 1000)));
      return respond(res, 429, "Too many requests");
    }
    counts.set(ip, count + 1);
    let timer: NodeJS.Timeout;
    if (stream) {
      streams++;
      res.on("close", () => {
        clearTimeout(timer);
        streams--;
      });
      res.writeHead(200, { "Content-Type": "text/event-stream", "X-Accel-Buffering": "no" });
      res.flushHeaders();
    }
    async function send() {
      try {
        await refresh();
        if (res.destroyed) return;
        const key = `${windowMs}:${buckets}`;
        let json = frames.get(key);
        if (!json) {
          json = JSON.stringify({ ...tape.read({ windowMs, buckets }), asset: base });
          if (frames.size < 16) frames.set(key, json);
        }
        if (!stream) return respond(res, 200, json, "application/json");
        if (!res.write(`data: ${json}\n\n`)) {
          res.once("drain", schedule);
        } else schedule();
      } catch {
        if (stream) res.end();
        else respond(res, 503, "Public feed unavailable");
      }
    }
    function schedule() {
      if (!res.destroyed)
        timer = setTimeout(send, Math.max(100, Math.min(intervalMs, expires - Date.now())));
    }
    void send();
  };
}
