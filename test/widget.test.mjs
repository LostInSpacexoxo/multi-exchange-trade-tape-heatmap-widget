import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { setImmediate } from "node:timers/promises";
import { JSDOM } from "jsdom";
import { computeHeatmap } from "../dist/index.js";

test("script mount, fragmented SSE, themes, inspection and stream lifecycle", async (t) => {
  const script = await readFile(new URL("../dist/widget.js", import.meta.url), "utf8");
  const dom = new JSDOM("<main></main>", {
    url: "https://embed.example",
    runScripts: "outside-only",
  });
  t.after(() => dom.window.close());
  const { window } = dom;
  const requests = [];
  const matrix = computeHeatmap(
    [
      {
        venue: "binance",
        market: "BTCUSDT",
        trades: [{ side: "buy", timestamp: 20001, notional: 40 }],
      },
      { venue: "okx", market: "BTC-USDT", trades: [], error: "Unavailable" },
    ],
    { now: 25000 },
  );
  const data = `data: ${JSON.stringify({ ...matrix, asset: "BTC" })}\n\n`;
  window.TextDecoderStream = TextDecoderStream;
  window.fetch = async (url, options) => {
    requests.push({ url, ...options });
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(new TextEncoder().encode(data.slice(0, 20)));
          controller.enqueue(new TextEncoder().encode(data.slice(20)));
          options.signal.addEventListener("abort", () => controller.close());
        },
      }),
    );
  };
  Object.defineProperty(window.document, "currentScript", {
    value: { src: "https://feed.example/widget.js" },
  });
  window.eval(script);
  const main = window.document.querySelector("main");
  assert.throws(() => window.TradeTape.mount(main, { key: "" }));
  const widget = window.TradeTape.mount(main, { theme: "light", window: "10s" });
  await setImmediate();
  assert.equal(requests[0].credentials, "omit");
  assert.equal(requests[0].referrerPolicy, "no-referrer");
  assert.equal(requests[0].url, "https://feed.example/api/heatmap?stream=1&window=10s");
  const root = widget.shadowRoot;
  assert.equal(root.querySelectorAll(".cell").length, 90);
  assert.match(root.querySelector("#line").getAttribute("d"), /^M0/);
  assert.equal(root.querySelector("#cvd").textContent, "+$40");
  assert.equal(root.querySelector(".failed").textContent, "OKX");
  root.querySelector(".cell:last-child").focus();
  assert.match(root.querySelector("#detail").textContent, /Buy \$40/);
  root.querySelector("#theme").click();
  assert.equal(widget.getAttribute("theme"), "dark");
  root.querySelector(".segments button:last-child").click();
  assert.ok(requests[0].signal.aborted);
  assert.match(requests[1].url, /window=1m$/);
  root.querySelector("#pause").click();
  assert.ok(requests[1].signal.aborted);
  assert.equal(root.querySelector("#status").textContent, "Paused");
  root.querySelector("#pause").click();
  widget.remove();
  assert.ok(requests[2].signal.aborted);
});
