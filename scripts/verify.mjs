import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { name, devDependencies } = JSON.parse(readFileSync("package.json", "utf8"));
const privateData = [
  /[/\\](?:workspace|home|users|root|private|tmp|var[/\\]folders|mnt|opt[/\\]build)(?:[/\\]|\b)/i,
  /\b[A-Za-z]:[\\/]|file:\/\/|https?:\/\/[^/\s]+@/i,
  /-----BEGIN [\w ]*PRIVATE KEY-----/,
  /\b(?:AKIA[A-Z0-9]{16}|gh[pousr]_[\w]{20,}|github_pat_\w{20,}|npm_[\w]{20,}|sk-[\w-]{20,})/,
  /(?:api[_-]?key|token|password|secret|passphrase|authorization|private[_-]?key)["']?\s*[:=]\s*["'`][^"'`\n]{4,}/i,
  /\bBearer\s+[\w.-]{8,}/i,
];
const temp = mkdtempSync(join(tmpdir(), "trade-tape-"));
function run(cmd, args, cwd = temp) {
  return execFileSync(cmd, args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] });
}
try {
  run("npm", ["pack", "--silent", "--pack-destination", temp], process.cwd());
  const [archive] = readdirSync(temp).filter((f) => f.endsWith(".tgz"));
  assert(archive);
  const files = run("tar", ["-tzf", archive]).trim().split("\n");
  for (const file of files) {
    assert.match(
      file,
      /^package\/(?:dist\/[\w-]+(?:\.js|\.d\.ts)|README\.md|LICENSE|package\.json)$/,
    );
    const contents = run("tar", ["-xOzf", archive, file]);
    for (const rule of privateData) {
      if (rule.test(file) || rule.test(contents))
        throw new Error(`Potential private data in ${file}`);
    }
  }
  for (const file of ["README.md", "LICENSE", "dist/widget.js", "dist/index.d.ts", "dist/cli.js"])
    assert(files.includes(`package/${file}`));
  console.log(`Scanned ${files.length} packed files`);
  writeFileSync(join(temp, "package.json"), JSON.stringify({ private: true, type: "module" }));
  run("npm", [
    "install",
    "--ignore-scripts",
    "--no-audit",
    "--no-fund",
    `./${archive}`,
    `typescript@${devDependencies.typescript}`,
    `@types/node@${devDependencies["@types/node"]}`,
  ]);
  assert.match(
    run("node_modules/.bin/trade-tape", ["--help"]),
    /snapshot.*\n.*watch.*\n.*serve.*\n.*embed/,
  );
  const source = `
 import { computeHeatmap, createHeatmapHandler, createTape, fetchTrades, venues } from "${name}";
 import { createServer } from "node:http";
 const matrix=computeHeatmap([], {windowMs:10000});
 if (matrix.aggregate.length !== 30 || venues.length !== 10 || typeof fetchTrades !== "function") throw Error();
 const tape=createTape({fetcher:async()=>[]});
 await tape.poll();
 const server=createServer(createHeatmapHandler({asset:"BTC"}));
 `;
  run(process.execPath, ["--input-type=module", "-e", source]);
  writeFileSync(
    join(temp, "consumer.mts"),
    `${source}
 import type {Feed,Heatmap,Trade,Venue} from "${name}";
 const poll:(asset?:string)=>Promise<Feed[]>=fetchTrades;
 const row:Heatmap=tape.read();
 const market:Venue=venues[0];
 const trade:Trade={id:"1",price:10,quantity:1,notional:10,side:"buy",timestamp:1000};
 `,
  );
  run("node_modules/.bin/tsc", [
    "--strict",
    "--noEmit",
    "--module",
    "NodeNext",
    "--target",
    "ES2022",
    "consumer.mts",
  ]);
  console.log("Installed CLI, ESM exports and strict consumer types passed");
} finally {
  rmSync(temp, { recursive: true, force: true });
}
