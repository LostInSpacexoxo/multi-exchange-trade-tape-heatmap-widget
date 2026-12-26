import { once } from "node:events";
import { createServer } from "node:http";

export async function listen(t, handler) {
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.close();
    server.closeAllConnections();
  });
  return `http://127.0.0.1:${server.address().port}`;
}
export const timestamp = 1740000000000;
export function fixtures(time = timestamp) {
  const pair = (f) => ["buy", "sell"].map((side, i) => f(side, i + 1));
  return {
    "/api/v4/spot/trades": pair((side, id) => ({
      side,
      id: String(id),
      create_time_ms: String(time),
      price: "10",
      amount: "2",
    })),
    "/api/v1/market/histories": {
      code: "200000",
      data: pair((side, id) => ({
        side,
        sequence: String(id),
        price: "10",
        size: "2",
        time: time * 1e6,
      })),
    },
    "/products/BTC-USD/trades": pair((side, trade_id) => ({
      side: side === "buy" ? "sell" : "buy",
      trade_id,
      price: "10",
      size: "2",
      time: new Date(time).toISOString(),
    })),
    "/info": pair((side, tid) => ({
      tid,
      side: side === "buy" ? "B" : "A",
      px: "10",
      sz: "2",
      time,
    })),
    "/0/public/Trades": {
      error: [],
      result: {
        XXBTZUSD: pair((side, id) => ["10", "2", time / 1000, side[0], "m", "", id]),
        last: "123",
      },
    },
    "/market/history/trade": {
      status: "ok",
      data: [
        {
          data: pair((direction, id) => ({
            direction,
            "trade-id": id,
            ts: time,
            price: 10,
            amount: 2,
          })),
        },
      ],
    },
    "/api/v3/trades": pair((side, id) => ({
      isBuyerMaker: side === "sell",
      price: "10",
      qty: "2",
      time,
      id,
    })),
    "/v5/market/recent-trade": {
      retCode: 0,
      result: {
        list: pair((side, execId) => ({
          side: side === "buy" ? "Buy" : "Sell",
          execId,
          price: "10",
          size: "2",
          time: String(time),
        })),
      },
    },
    "/api/v5/market/trades": {
      code: "0",
      msg: "",
      data: pair((side, tradeId) => ({ side, tradeId, px: "10", sz: "2", ts: String(time) })),
    },
    "/api/v3/market/fills": {
      code: "00000",
      data: pair((side, execId) => ({ side, execId, price: "10", size: "2", ts: String(time) })),
    },
  };
}
export async function mockExchanges(t, data = fixtures()) {
  const calls = [];
  process.env.FIXTURE_ORIGIN = await listen(t, async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url, "http://localhost");
    calls.push({ url, headers: req.headers, body, method: req.method });
    const payload = data[url.pathname];
    res.writeHead(payload ? 200 : 503, { "content-type": "application/json" });
    res.end(JSON.stringify(payload ?? { message: "upstream diagnostic" }));
  });
  return calls;
}
