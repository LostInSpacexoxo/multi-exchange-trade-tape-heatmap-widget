import assert from "node:assert/strict";
import test from "node:test";
import { computeHeatmap, createTape } from "../dist/index.js";

const fill = (id, timestamp, side, notional) => ({
  id,
  timestamp,
  side,
  notional,
  price: notional,
  quantity: 1,
});
const gate = {
  venue: "gateio",
  market: "BTC_USDT",
  trades: [
    fill("a", 10000, "buy", 60),
    fill("b", 19999, "sell", 20),
    fill("c", 20000, "sell", 80),
    fill("d", 9999, "buy", 1000),
    fill("e", 30001, "sell", 500),
  ],
};
const okx = { venue: "okx", market: "BTC-USDT", trades: [fill("a", 20001, "buy", 20)] };
const options = { now: 30000, windowMs: 10000, buckets: 3 };

test("aligned half-open windows, signed peak scaling and rolling CVD", () => {
  const matrix = computeHeatmap([gate, okx], options);
  assert.deepEqual(matrix.rows[0].cells[0], {
    start: 10000,
    buy: 60,
    sell: 20,
    delta: 40,
    imbalance: 0.5,
    cvd: 40,
    intensity: 0.5,
  });
  assert.deepEqual(
    matrix.rows[0].cells.map((c) => c.intensity),
    [0.5, -1, 0],
  );
  assert.deepEqual(
    matrix.aggregate.map((c) => c.cvd),
    [40, -20, -20],
  );
  assert.equal(matrix.aggregate[1].imbalance, -0.6);
  assert.equal(matrix.aggregate[2].imbalance, 0);
  assert.deepEqual(
    computeHeatmap([], options).aggregate.map((c) => c.intensity),
    [0, 0, 0],
  );
  for (const invalid of [{ windowMs: 0 }, { buckets: 121 }, { buckets: 1.2 }, { now: NaN }])
    assert.throws(() => computeHeatmap([], invalid));
});

test("overlapping polls, retained history on failure and expiration", async () => {
  let polls = 0;
  const tape = createTape({
    fetcher: async () => [
      ++polls === 3 ? { ...gate, trades: [], error: "Unavailable" } : gate,
      okx,
    ],
    clock: () => 30000,
  });
  await tape.poll();
  await tape.poll();
  await tape.poll();
  const matrix = tape.read(options);
  assert.equal(matrix.rows[0].error, "Unavailable");
  assert.equal(matrix.aggregate.at(-1).cvd, -20);
  assert.equal(tape.read({ ...options, now: 70000 }).aggregate.at(-1).cvd, 0);
});
