import assert from "node:assert/strict";
import test from "node:test";
import { createHeatmapHandler } from "../dist/index.js";
import { listen } from "./fixtures.mjs";

test("JSON and SSE share one poll even for concurrent windows", async (t) => {
  let polls = 0;
  const base = await listen(
    t,
    createHeatmapHandler({
      fetcher: async () => {
        polls++;
        return [];
      },
    }),
  );
  const url = `${base}/api/heatmap`;
  const [one, two] = await Promise.all([fetch(url), fetch(`${url}?window=30s&buckets=4`)]);
  assert.equal(one.headers.get("access-control-allow-origin"), "*");
  assert.equal((await one.json()).windowMs, 10000);
  const matrix = await two.json();
  assert.equal(matrix.windowMs, 30000);
  assert.equal(matrix.aggregate.length, 4);
  const stream = await fetch(url, { headers: { Accept: "text/event-stream" } });
  assert.match(stream.headers.get("content-type"), /event-stream/);
  const reader = stream.body.getReader();
  const chunk = new TextDecoder().decode((await reader.read()).value);
  assert.equal(JSON.parse(chunk.slice(6)).now, matrix.now);
  await reader.cancel();
  assert.equal(polls, 1);
});
test("rejects credentials, arbitrary options and bodies before polling", async (t) => {
  assert.throws(() => createHeatmapHandler({ apiKey: "" }), /Unsupported/);
  const base = await listen(t, createHeatmapHandler({ fetcher: () => assert.fail() }));
  const url = `${base}/api/heatmap`;
  for (const suffix of [
    "?key=",
    "?window=0",
    "?window=10s&window=1m",
    "?buckets=121",
    "?buckets=0x10",
    "?stream=2",
    "?asset=BTC",
    "?api_key=",
  ]) {
    assert.equal((await fetch(url + suffix)).status, 400);
  }
  for (const name of ["authorization", "x-api-key", "cookie", "api_key", "x-auth"]) {
    assert.equal((await fetch(url, { headers: { [name]: "" } })).status, 400);
  }
  assert.equal((await fetch(url, { method: "POST", body: "{}" })).status, 405);
  assert.equal((await fetch(url, { method: "OPTIONS" })).status, 204);
  assert.equal((await fetch(`${base}/missing`)).status, 404);
});
test("limits requests and sanitizes upstream errors", async (t) => {
  const base = await listen(
    t,
    createHeatmapHandler({
      rateLimit: 1,
      fetcher: async () => {
        throw new Error("sensitive diagnostic");
      },
    }),
  );
  const url = `${base}/api/heatmap`;
  const failure = await fetch(url);
  assert.equal(failure.status, 503);
  assert.doesNotMatch(await failure.text(), /diagnostic/);
  assert.equal((await fetch(url)).status, 429);
});

test("widget and iframe assets validate page inputs without polling", async (t) => {
  let polls = 0;
  const base = await listen(
    t,
    createHeatmapHandler({
      fetcher: async () => {
        polls++;
        return [];
      },
    }),
  );
  assert.match(await (await fetch(base)).text(), /<trade-tape/);
  const script = await fetch(`${base}/widget.js`);
  assert.match(script.headers.get("content-type"), /javascript/);
  assert.match(await script.text(), /customElements.define/);
  const frame = await fetch(`${base}/iframe?theme=light&window=30s`);
  assert.match(await frame.text(), /<trade-tape theme="light" window="30s"/);
  for (const path of ["/widget.js?key=", "/iframe?theme=unknown", "/?window=20s"]) {
    assert.equal((await fetch(base + path)).status, 400);
  }
  assert.equal(polls, 0);
});

test("SSE refreshes after expiry and merges repeated trades", { timeout: 6000 }, async (t) => {
  let polls = 0;
  const base = await listen(
    t,
    createHeatmapHandler({
      intervalMs: 1000,
      fetcher: async () => {
        polls++;
        return [
          {
            venue: "binance",
            market: "BTCUSDT",
            trades: Array.from({ length: polls }, (_, id) => ({
              id: String(id),
              timestamp: Date.now(),
              side: "buy",
              notional: 20,
              quantity: 2,
              price: 10,
            })),
          },
        ];
      },
    }),
  );
  const res = await fetch(`${base}/api/heatmap?stream=1&buckets=3`);
  let buffer = "";
  const values = [];
  for await (const part of res.body.pipeThrough(new TextDecoderStream())) {
    const frames = (buffer + part).split("\n\n");
    buffer = frames.pop();
    for (const frame of frames) values.push(JSON.parse(frame.slice(6)).aggregate.at(-1).cvd);
    if (values.length >= 2) break;
  }
  assert.deepEqual(values, [20, 40]);
});
