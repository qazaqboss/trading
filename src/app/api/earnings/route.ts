import { connection, type NextRequest } from "next/server";
import { STOCKS } from "@/lib/assets";
import { earningsCalendar } from "@/lib/extended";
import { getMarket } from "@/lib/market";
import { nextTradingDay, nyClock } from "@/lib/ta";
import type { EarningsItem } from "@/lib/types";

/** Earnings calendar for the next N trading days (default 5): GET /api/earnings?days=5 */
export async function GET(req: NextRequest) {
  await connection();
  const n = Math.min(10, Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? 5)));
  const today = nyClock(Math.floor(Date.now() / 1000)).date;
  const days: string[] = [nextTradingDay(today, true)];
  while (days.length < n) days.push(nextTradingDay(days[days.length - 1]));

  let res: { items: EarningsItem[]; sources: string[]; errors: string[] } = { items: [], sources: [], errors: [] };
  if (process.env.MARKET_DEMO !== "1") res = await earningsCalendar(days);
  if (!res.items.length) {
    const market = await getMarket();
    if (market.source === "demo" || process.env.MARKET_DEMO === "1") {
      // offline placeholder so the UI can be previewed
      res = {
        sources: ["demo"],
        errors: res.errors,
        items: STOCKS.slice(0, 14).map((s, i) => ({
          symbol: s.symbol,
          company: s.name,
          date: days[i % days.length],
          time: i % 3 === 0 ? "bmo" : i % 3 === 1 ? "amc" : "unknown",
          marketCap: (14 - i) * 1.5e11,
          epsEstimate: Number((0.5 + (i % 5) * 0.37).toFixed(2)),
          lastYearEps: Number((0.4 + (i % 4) * 0.33).toFixed(2)),
          numEstimates: 8 + i,
          source: "demo",
        })),
      };
    }
  }
  return Response.json({ days, ...res }, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } });
}
