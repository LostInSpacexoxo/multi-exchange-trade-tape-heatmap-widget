import "./loopback.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { fetchTrades, venues } from "../dist/index.js";
import { fixtures, mockExchanges, timestamp } from "./fixtures.mjs";

test("ten SDKs send public requests and normalize both taker sides", async (t) => {
  const data = fixtures();
  const calls = await mockExchanges(t, data);
  const feeds = await fetchTrades();
  assert.equal(feeds.length, 10);
  assert.deepEqual(calls.map((c) => c.url.pathname).sort(), Object.keys(data).sort());
  for (const { url, method, headers, body } of calls) {
    assert.doesNotMatch(
      Object.keys(headers).join(" "),
      /authorization|api-?key|signature|passphrase/i,
    );
    assert.doesNotMatch(url.search, /signature|api-?key/i);
    if (url.pathname === "/info") {
      assert.equal(method, "POST");
      assert.deepEqual(JSON.parse(body), { type: "recentTrades", coin: "BTC" });
    } else assert.equal(method, "GET");
  }
  assert.deepEqual(
    feeds.map((f) => f.venue),
    venues,
  );
  for (const feed of feeds) {
    assert.deepEqual(
      feed.trades,
      ["buy", "sell"].map((side, i) => ({
        price: 10,
        quantity: 2,
        notional: 20,
        side,
        id: String(i + 1),
        timestamp,
      })),
      feed.venue,
    );
  }
});
test("isolates malformed venues and upstream failures", async (t) => {
  const data = fixtures();
  delete data["/info"];
  data["/api/v3/trades"][0].qty = "-3";
  data["/api/v4/spot/trades"][0].side = "unknown";
  await mockExchanges(t, data);
  const feeds = await fetchTrades();
  assert.deepEqual(
    feeds.filter((f) => f.error).map((f) => f.venue),
    ["gateio", "hyperliquid", "binance"],
  );
  assert.doesNotMatch(JSON.stringify(feeds), /diagnostic/);
  await assert.rejects(fetchTrades("BTC?"));
});
