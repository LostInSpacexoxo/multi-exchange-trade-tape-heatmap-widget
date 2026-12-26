(() => {
  type Snapshot = import("./heatmap.js").Heatmap & { asset: string };
  type Cell = import("./heatmap.js").Cell;
  type Venue = import("./venues.js").Venue;
  type Options = { theme?: "dark" | "light"; window?: "10s" | "30s" | "1m" };
  if (customElements.get("trade-tape")) return;
  const script = document.currentScript as HTMLScriptElement | null;
  const origin = new URL(script?.src || location.href).origin;
  const names: Record<Venue, string> = {
    gateio: "Gate.io",
    kucoin: "KuCoin",
    coinbase: "Coinbase",
    hyperliquid: "Hyperliquid",
    kraken: "Kraken",
    htx: "HTX",
    binance: "Binance",
    bybit: "Bybit",
    okx: "OKX",
    bitget: "Bitget",
  };
  const short = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 });
  const amount = (n: number, signed = false) =>
    `${n < 0 ? "−" : signed && n > 0 ? "+" : ""}$${short.format(Math.abs(n))}`;
  const utc = (n: number) => new Date(n).toISOString().slice(11, 19);
  const icon = (path: string) =>
    `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
  const pause = icon("M9 5v14M15 5v14");
  const play = icon("M6 4l13 8-13 8Z");
  const themeIcon = icon(
    "M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
  );
  const template = document.createElement("template");
  template.innerHTML = `
<style>
:host{display:block;container-type:inline-size;color-scheme:dark;--bg:#11161f;--sub:#161e29;--line:#28313f;--blank:#202a38;--text:#edf3fb;--mute:#9aaabe;--buy:#33dfb2;--sell:#ff706f;--active:#303c4d;--aqua:#63dfcd}
:host([theme=light]){color-scheme:light;--bg:#fff;--sub:#f7f9fc;--line:#dce3eb;--blank:#e9eef5;--text:#162034;--mute:#586982;--buy:#00815f;--sell:#cc3948;--active:white;--aqua:#00796b}
*{box-sizing:border-box}
article{background:var(--bg);color:var(--text);border:1px solid var(--line);border-radius:16px;overflow:hidden;font:14px/1.45 system-ui,sans-serif;--pad:clamp(14px,2.7cqw,32px)}
header,.toolbar,footer,.flex,.labels,.balance{display:flex;align-items:center;justify-content:space-between;gap:12px}
header,footer,.toolbar{padding:18px var(--pad);flex-wrap:wrap}
header{border-bottom:1px solid var(--line)}
h1,h2{margin:0;font-size:19px;font-weight:650;letter-spacing:-.5px}
h2{font-size:16px}
.logo{color:var(--aqua);width:29px;height:29px}
#asset{font-weight:600;background:var(--blank);border-radius:5px;font-size:12px;padding:4px 9px}
small,.labels,footer,.balance{font-size:12px;color:var(--mute)}
#status{font:600 12px system-ui;color:var(--mute);display:flex;align-items:center;gap:7px;margin-right:5px}
#status:before{content:"";width:6px;height:6px;background:currentColor;border-radius:50%;box-shadow:0 0 0 4px color-mix(in srgb,currentColor 12%,transparent)}
#status.live,.buy{color:var(--buy)}.sell{color:var(--sell)}
button{cursor:pointer;display:grid;place-items:center;border:1px solid var(--line);background:var(--sub);border-radius:7px;color:var(--mute);height:32px;min-width:32px;font:600 12px system-ui}
button:hover,button[aria-pressed=true]{color:var(--text);background:var(--active)}
button:focus-visible,.cell:focus-visible{outline:2px solid var(--aqua)}
.controls{gap:7px}
.segments{gap:2px;background:var(--sub);border:1px solid var(--line);padding:3px;border-radius:9px}
.segments button{height:26px;width:44px;border:0;border-radius:5px}
.summary{display:grid;grid-template-columns:1.2fr 1fr;border-bottom:1px solid var(--line);background:var(--sub);padding:26px 0}
.summary>div{padding:0 var(--pad)}
.summary>div+div{border-left:1px solid var(--line)}
.summary .stats{gap:20px;display:grid;grid-template-columns:max-content 1fr;align-items:center}
strong,.num,.axis,#detail{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-variant-numeric:tabular-nums}
strong{font-size:clamp(19px,2.3cqw,29px);font-weight:600;letter-spacing:-.7px;display:block;margin:3px 0}
#cvd{font-size:clamp(24px,3cqw,36px)}
.spark{width:100%;height:84px;overflow:visible}
.bar{margin:8px 0;height:5px;background:var(--sell);border-radius:3px;overflow:hidden}
.bar div{background:var(--buy);height:100%;width:50%}
.end{text-align:right}
.tape{padding:0 var(--pad) 16px}
.row{display:grid;grid-template-columns:116px 1fr 100px;align-items:center;gap:12px;margin:5px 0;min-height:30px}
.row.labels{min-height:22px;margin:0 0 7px}
.row.total{border-top:1px solid var(--line);padding-top:12px;margin-top:12px;font-weight:650}
.name{font-size:13px;font-weight:550;display:flex;gap:8px;align-items:center}
.name:before{content:"";width:6px;height:6px;border-radius:50%;background:var(--mute)}
.name.failed:before{background:var(--sell)}
.num{text-align:right;font-size:13px}
.axis,.cells{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:3px}
.axis{font-size:11px;position:relative;display:block;height:16px}.axis span{position:absolute;transform:translateX(-50%)}.axis span:first-child{transform:none}.axis span:last-child{transform:translateX(-100%)}
.cells{height:30px}
.cell{background:var(--blank);border-radius:3px;cursor:crosshair}
.cell:hover,.cell:focus{outline:2px solid var(--text);outline-offset:-1px}
#detail{color:var(--mute);min-height:36px;font-size:12px;display:flex;align-items:center;margin-top:8px}
footer{border-top:1px solid var(--line);padding-block:14px}
.legend{width:100px;height:8px;border-radius:2px;background:linear-gradient(90deg,var(--sell),var(--blank),var(--buy))}
@container(max-width:780px){
.summary{grid-template-columns:1fr;padding:16px 0;gap:15px}
.summary>div+div{border:0}.spark{height:58px}.labels .axis span:nth-child(even):not(:last-child){display:none}
.row{grid-template-columns:90px 1fr 74px;gap:6px}.num,.name{font-size:11px}.cells{gap:2px}.name{gap:4px}
}
@container(max-width:490px){
header,.toolbar{padding-block:12px;gap:6px}h1{font-size:16px}.logo{width:20px}.flex{gap:6px}
#asset{font-size:11px;padding:3px 5px}
#status{font-size:11px}
.row{grid-template-columns:70px 1fr 62px;gap:4px;margin:3px 0;min-height:24px}
.cells{gap:1px;height:24px}.cell{border-radius:1px}.name:not(.failed):before{display:none}
.axis span:not(:first-child,:last-child){display:none}.axis{font-size:10px}
#detail{font-size:11px;min-height:48px}
}
</style>
<article>
<header>
 <div class="flex"><svg class="logo" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" aria-hidden="true"><path d="M3 15v6M11 8v17M19 4v15M27 11v6"/></svg><h1>Trade Tape</h1><span id="asset">—</span></div>
 <div class="flex controls"><span id="status" role="status">Connecting</span><button id="pause" aria-label="Pause live updates">${pause}</button><button id="theme" aria-label="Toggle theme">${themeIcon}</button></div>
</header>
<section class="summary">
 <div class="stats">
  <div><small>Aggregate CVD</small><strong id="cvd">—</strong><small id="span">Rolling window</small></div>
  <svg class="spark" viewBox="0 0 300 80" preserveAspectRatio="none" role="img" aria-label="Cumulative volume delta">
   <defs><linearGradient id="fade" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".28"/><stop offset="100%" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
   <path id="zero" stroke="var(--mute)" opacity=".4" stroke-dasharray="4 4"/>
   <path id="fill" fill="url(#fade)"/><path id="line" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" fill="none" stroke-linejoin="round"/>
  </svg>
 </div>
 <div><div class="flex"><div><small>Aggressive buys</small><strong id="buy" class="buy">—</strong></div><div class="end"><small>Aggressive sells</small><strong id="sell" class="sell">—</strong></div></div>
 <div class="bar"><div id="ratio"></div></div><div class="balance"><span id="bp">—</span><span id="sp">—</span></div></div>
</section>
<div class="toolbar"><div class="flex"><h2>Volume delta</h2><small id="count"></small></div><div class="flex segments" aria-label="Time bucket"><button>10s</button><button>30s</button><button>1m</button></div></div>
<div class="tape">
 <div class="row labels"><span>Venue</span><div class="axis"></div><span class="end">CVD</span></div>
 <div id="rows"></div><div id="detail">Waiting for public trades…</div>
</div>
<footer><div class="flex">Sell<div class="legend"></div>Buy</div><span id="time">USD / USDT · Spot + perpetual</span></footer>
</article>`;

  class TradeTape extends HTMLElement {
    private root = this.attachShadow({ mode: "open" });
    private connection?: AbortController;
    private paused = false;
    private interval = "10s";
    private get(selector: string) {
      return this.root.querySelector<HTMLElement>(selector) as HTMLElement;
    }
    constructor() {
      super();
      this.root.append(template.content.cloneNode(true));
      this.get("#theme").onclick = () =>
        this.setAttribute("theme", this.getAttribute("theme") === "light" ? "dark" : "light");
      this.get("#pause").onclick = () => {
        this.paused = !this.paused;
        this.get("#pause").innerHTML = this.paused ? play : pause;
        this.get("#pause").setAttribute(
          "aria-label",
          this.paused ? "Resume live updates" : "Pause live updates",
        );
        this.start();
      };
      for (const button of this.root.querySelectorAll(".segments button")) {
        button.addEventListener("click", () =>
          this.setAttribute("window", button.textContent || "10s"),
        );
      }
    }
    static observedAttributes = ["window"];
    attributeChangedCallback() {
      if (this.isConnected) this.start();
    }
    connectedCallback() {
      this.start();
    }
    disconnectedCallback() {
      this.connection?.abort();
    }
    private status(label: string) {
      this.get("#status").textContent = label;
      this.get("#status").classList.toggle("live", label === "Live");
    }
    private start() {
      this.connection?.abort();
      const option = this.getAttribute("window");
      this.interval = option === "30s" || option === "1m" ? option : "10s";
      for (const button of this.root.querySelectorAll<HTMLButtonElement>(".segments button")) {
        button.setAttribute("aria-pressed", String(this.interval === button.textContent));
        button.disabled = this.paused;
      }
      if (this.paused) return this.status("Paused");
      this.status("Connecting");
      this.connection = new AbortController();
      void this.stream(this.connection.signal);
    }
    private async stream(signal: AbortSignal) {
      try {
        const response = await fetch(`${origin}/api/heatmap?stream=1&window=${this.interval}`, {
          credentials: "omit",
          referrerPolicy: "no-referrer",
          redirect: "error",
          signal,
        });
        if (!response.ok || !response.body) throw new Error();
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        try {
          while (!signal.aborted) {
            const { value, done } = await reader.read();
            if (done || signal.aborted) break;
            const events = (buffer + value).split("\n\n");
            buffer = events.pop() ?? "";
            for (const event of events)
              if (event.startsWith("data: ")) this.draw(JSON.parse(event.slice(6)));
          }
        } finally {
          await reader.cancel();
        }
      } catch {
        // Transient network errors leave the last complete frame visible.
      }
      if (signal.aborted) return;
      this.status("Retrying");
      const timer = setTimeout(() => this.start(), 5000);
      signal.addEventListener("abort", () => clearTimeout(timer), { once: true });
    }
    private draw(data: Snapshot) {
      const { rows, aggregate } = data;
      const online = rows.filter((row) => !row.error).length;
      this.status(online ? "Live" : "Offline");
      this.get("#asset").textContent = data.asset;
      this.get("#count").textContent = `${online}/${rows.length} venues`;
      this.get("#time").textContent = `USD / USDT · Spot + perpetual · ${utc(data.now)} UTC`;
      this.get("#span").textContent = `Last ${(aggregate.length * data.windowMs) / 60000} min`;
      const buy = aggregate.reduce((sum, c) => sum + c.buy, 0);
      const sell = aggregate.reduce((sum, c) => sum + c.sell, 0);
      const share = buy + sell ? (100 * buy) / (buy + sell) : 50;
      this.get("#buy").textContent = amount(buy);
      this.get("#sell").textContent = amount(sell);
      this.get("#ratio").style.width = `${share}%`;
      this.get("#bp").textContent = buy + sell ? `${share.toFixed(1)}%` : "—";
      this.get("#sp").textContent = buy + sell ? `${(100 - share).toFixed(1)}%` : "—";
      const values = [0, ...aggregate.map((c) => c.cvd)];
      const cvd = values.at(-1) ?? 0;
      this.get("#cvd").textContent = amount(cvd, true);
      this.get("#cvd").className = cvd < 0 ? "sell" : "buy";
      this.get(".spark").setAttribute("class", `spark ${cvd < 0 ? "sell" : "buy"}`);
      const min = Math.min(...values),
        max = Math.max(...values);
      const y = (n: number) => (max === min ? 40 : 74 - (68 * (n - min)) / (max - min));
      const line = values
        .map((n, i) => `${i ? "L" : "M"}${(i * 300) / aggregate.length} ${y(n)}`)
        .join("");
      this.get("#zero").setAttribute("d", `M0 ${y(0)}H300`);
      this.get("#line").setAttribute("d", line);
      this.get("#fill").setAttribute("d", `${line}V80H0Z`);
      this.get(".axis").replaceChildren(
        ...aggregate
          .filter((_, i) => i % 6 === 0 || i === aggregate.length - 1)
          .map((c) => {
            const label = document.createElement("span");
            label.textContent = utc(c.start);
            const index = aggregate.indexOf(c);
            const position =
              index === 0
                ? 0
                : index === aggregate.length - 1
                  ? 1
                  : (index + 0.5) / aggregate.length;
            label.style.left = `${position * 100}%`;
            return label;
          }),
      );
      const container = this.get("#rows");
      const series = [
        ...rows.map((r) => ({ name: names[r.venue], ...r })),
        { name: "All venues", cells: aggregate, market: "", error: undefined },
      ];
      series.forEach(({ name, market, error, cells }, index) => {
        let row = container.children.item(index);
        if (!row) {
          row = document.createElement("div");
          row.className = market ? "row" : "row total";
          row.innerHTML =
            '<span class="name"></span><div class="cells"></div><span class="num"></span>';
          container.append(row);
        }
        const label = row.querySelector(".name") as HTMLElement;
        label.textContent = name;
        label.title = error ? `${market} · Feed unavailable` : market;
        label.classList.toggle("failed", !!error);
        const total = row.querySelector(".num") as HTMLElement;
        const value = cells.at(-1)?.cvd ?? 0;
        total.textContent = error ? "Offline" : amount(value, true);
        total.className = `num ${error || value < 0 ? "sell" : value ? "buy" : ""}`;
        const grid = row.querySelector(".cells") as HTMLElement;
        cells.forEach((c, i) => {
          let cell = grid.children.item(i) as HTMLElement | null;
          if (!cell) {
            cell = document.createElement("span");
            cell.className = "cell";
            cell.tabIndex = i === cells.length - 1 ? 0 : -1;
            cell.onkeydown = (e) => {
              if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
                e.preventDefault();
                (
                  grid.children.item(i + (e.key === "ArrowLeft" ? -1 : 1)) as HTMLElement | null
                )?.focus();
              }
            };
            grid.append(cell);
          }
          cell.style.background = c.intensity
            ? `color-mix(in srgb,var(--${c.delta > 0 ? "buy" : "sell"}) ${14 + 86 * Math.sqrt(Math.abs(c.intensity))}%,var(--blank))`
            : "";
          const detail = this.description(name, c);
          cell.setAttribute("aria-label", detail);
          cell.onpointerenter = cell.onfocus = () => {
            this.get("#detail").textContent = detail;
          };
          cell.onpointerleave = cell.onblur = () => this.hint();
        });
      });
      this.hint();
    }
    private description(name: string, c: Cell) {
      return `${name} · ${utc(c.start)} UTC · Buy ${amount(c.buy)} · Sell ${amount(c.sell)} · Δ ${amount(c.delta, true)} · CVD ${amount(c.cvd, true)} · Imbalance ${(c.imbalance * 100).toFixed(1)}%`;
    }
    private hint() {
      const selected = this.root.querySelector(".cell:hover, .cell:focus");
      this.get("#detail").textContent =
        selected?.getAttribute("aria-label") ?? "Select a cell for trade flow details";
    }
  }
  customElements.define("trade-tape", TradeTape);
  Object.assign(window, {
    TradeTape: {
      mount(target: Element, options: Options = {}) {
        if (Object.keys(options).some((key) => key !== "window" && key !== "theme"))
          throw new TypeError("Only theme and window are supported");
        const tape = document.createElement("trade-tape");
        if (options.theme === "light" || options.theme === "dark")
          tape.setAttribute("theme", options.theme);
        if (options.window && ["10s", "30s", "1m"].includes(options.window))
          tape.setAttribute("window", options.window);
        target.append(tape);
        return tape;
      },
    },
  });
})();
