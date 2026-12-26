if (process.env.RUN_LIVE_TESTS !== "1") {
  console.error("Set RUN_LIVE_TESTS=1 to contact public exchanges.");
  process.exit(1);
}
const { fetchTrades } = await import("../dist/index.js");
for (const feed of await fetchTrades()) {
  const ok = !feed.error && feed.trades.length > 0;
  console.log(`${feed.venue} ${ok ? "PASS" : "FAIL"} (${feed.trades.length} trades)`);
  if (!ok) process.exitCode = 1;
}
