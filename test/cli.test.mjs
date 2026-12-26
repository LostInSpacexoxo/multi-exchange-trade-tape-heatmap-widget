import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import { promisify } from "node:util";
import { fixtures, mockExchanges } from "./fixtures.mjs";

const args = ["--import", "./test/loopback.mjs", "dist/cli.js"];
const run = async (...options) =>
  (await promisify(execFile)(process.execPath, [...args, ...options], { timeout: 15000 })).stdout;

test("snapshot formats and bounded watch stream", async (t) => {
  await mockExchanges(t, fixtures(Date.now() - 10000));
  assert.match(await run("snapshot"), /Venue.*Buy.*Sell.*Delta.*CVD[\s\S]*Total/);
  for (const format of ["json", "ndjson"]) {
    const text = await run("snapshot", "--format", format, "--window", "30s");
    if (format === "ndjson") assert.equal(text.trim().split("\n").length, 1);
    const matrix = JSON.parse(text);
    assert.equal(matrix.rows.length, 10);
    assert.equal(matrix.windowMs, 30000);
    assert.equal(
      matrix.aggregate.reduce((sum, c) => sum + c.buy, 0),
      200,
    );
  }
  const lines = (await run("watch", "--count", "2", "--interval", "1000")).trim().split("\n");
  assert.equal(lines.length, 2);
  for (const line of lines)
    assert.equal(
      JSON.parse(line).aggregate.reduce((sum, c) => sum + c.sell, 0),
      200,
    );
});
test("help, snippets and unsupported options", async () => {
  assert.match(await run("--help"), /snapshot/);
  const html = await run("embed", "--theme", "light", "--origin", "https://example.org");
  assert.match(html, /script .*https:\/\/example.org\/widget.js/);
  assert.match(html, /<iframe .*iframe\?theme=light/);
  await assert.rejects(run("embed", "--origin", "https://example.org/?key="));
  await assert.rejects(run("serve", "--key", ""));
  await assert.rejects(run("snapshot", "--window", "0"));
});
test("serve binds a loopback port and exposes the configured feed", async (t) => {
  await mockExchanges(t);
  const child = spawn(process.execPath, [...args, "serve", "--port", "0"], { timeout: 15000 });
  t.after(() => child.kill());
  const [output] = await once(child.stdout, "data");
  const url = output.toString().trim();
  assert.match(url, /^http:\/\/127\.0\.0\.1:\d+$/);
  const { rows } = await (await fetch(`${url}/api/heatmap`)).json();
  assert.equal(rows.filter((row) => !row.error).length, 10);
});
