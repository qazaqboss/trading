import { connection, type NextRequest } from "next/server";
import { extendedQuotes } from "@/lib/extended";
import { getMarket } from "@/lib/market";
import { usSessionAt } from "@/lib/ta";
import type { ExtQuote } from "@/lib/types";

const SYMBOL_RE = /^[A-Z0-9.\-]{1,10}$/;

/** Pre-market / after-hours prices: GET /api/extended?symbols=NVDA,AAPL */
export async function GET(req: NextRequest) {
  await connection();
  const symbols = [...new Set((req.nextUrl.searchParams.get("symbols") ?? "").split(","))]
    .map((s) => s.trim().toUpperCase())
    .filter((s) => SYMBOL_RE.test(s))
    .slice(0, 80);
  const session = usSessionAt(Math.floor(Date.now() / 1000));
  if (!symbols.length) return Response.json({ session, items: [] });

  let items: ExtQuote[] = [];
  let source = "yahoo";
  if (process.env.MARKET_DEMO !== "1") items = await extendedQuotes(symbols).catch(() => []);
  if (!items.length) {
    const market = await getMarket();
    if (market.source === "demo" || process.env.MARKET_DEMO === "1") {
      source = "demo";
      items = symbols.flatMap((s) => {
        const a = market.assets.find((x) => x.symbol === s);
        if (!a) return [];
        const seed = [...s].reduce((x, c) => x + c.charCodeAt(0), 0);
        const pre = ((seed % 13) - 6) / 3 + (Math.random() - 0.5) * 0.2;
        const post = ((seed % 7) - 3) / 4 + (Math.random() - 0.5) * 0.2;
        const prev = a.history[a.history.length - 2]?.c ?? a.m.price;
        return [{ symbol: s, name: a.name, regular: a.m.price, prevClose: prev, pre: { price: prev * (1 + pre / 100), chPct: pre }, post: { price: a.m.price * (1 + post / 100), chPct: post } }];
      });
    }
  }
  return Response.json({ session, source, items }, { headers: { "Cache-Control": "no-store" } });
}
