import "server-only";
import { yahooCrumb } from "./finviz";
import { mapLimit } from "./yahoo";
import type { EarningsItem, ExtQuote } from "./types";

const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

async function getJson<T>(url: string, ms = 9000, headers: Record<string, string> = {}): Promise<T> {
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json, text/plain, */*", ...headers }, signal: ctrl.signal, cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return (await r.json()) as T;
  } finally {
    clearTimeout(id);
  }
}

/* ───────────── Pre-market / after-hours quotes ───────────── */

interface YQuote {
  symbol: string;
  shortName?: string;
  marketState?: string;
  regularMarketPrice?: number;
  regularMarketPreviousClose?: number;
  preMarketPrice?: number;
  preMarketChangePercent?: number;
  postMarketPrice?: number;
  postMarketChangePercent?: number;
}

export function parseYahooQuotes(rows: YQuote[]): ExtQuote[] {
  return rows
    .filter((q) => q.regularMarketPrice != null)
    .map((q) => ({
      symbol: q.symbol,
      name: q.shortName,
      state: q.marketState,
      regular: q.regularMarketPrice!,
      prevClose: q.regularMarketPreviousClose ?? q.regularMarketPrice!,
      pre: q.preMarketPrice ? { price: q.preMarketPrice, chPct: q.preMarketChangePercent ?? 0 } : undefined,
      post: q.postMarketPrice ? { price: q.postMarketPrice, chPct: q.postMarketChangePercent ?? 0 } : undefined,
    }));
}

/** Batch quote with pre/post fields (needs Yahoo cookie + crumb, like yfinance). */
async function yahooExtended(symbols: string[]): Promise<ExtQuote[]> {
  const { cookie, crumb } = await yahooCrumb();
  const fields = "shortName,marketState,regularMarketPrice,regularMarketPreviousClose,preMarketPrice,preMarketChangePercent,postMarketPrice,postMarketChangePercent";
  const j = await getJson<{ quoteResponse: { result?: YQuote[] } }>(
    `https://query2.finance.yahoo.com/v7/finance/quote?symbols=${symbols.map(encodeURIComponent).join(",")}&fields=${fields}&crumb=${encodeURIComponent(crumb)}`,
    9000,
    { cookie },
  );
  return parseYahooQuotes(j.quoteResponse.result ?? []);
}

interface ChartPP {
  chart: {
    result?: {
      meta: {
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
        currentTradingPeriod?: { pre: { start: number; end: number }; regular: { start: number; end: number }; post: { start: number; end: number } };
      };
      timestamp?: number[];
      indicators: { quote: { close: (number | null)[] }[] };
    }[];
  };
}

/** Fallback without crumb: 1-minute chart incl. extended hours; the last bar's window tells pre vs post. */
export function parseChartExtended(symbol: string, j: ChartPP): ExtQuote | null {
  const r = j.chart.result?.[0];
  const meta = r?.meta;
  if (!r || !meta?.regularMarketPrice) return null;
  const regular = meta.regularMarketPrice;
  const prev = meta.previousClose ?? meta.chartPreviousClose ?? regular;
  const ts = r.timestamp ?? [];
  const closes = r.indicators.quote[0]?.close ?? [];
  const p = meta.currentTradingPeriod;
  let lastPre: number | undefined;
  let lastPost: number | undefined;
  ts.forEach((t, i) => {
    const c = closes[i];
    if (c == null || !p) return;
    if (t >= p.pre.start && t < p.pre.end) lastPre = c;
    if (t >= p.post.start && t < p.post.end) lastPost = c;
  });
  return {
    symbol,
    regular,
    prevClose: prev,
    pre: lastPre ? { price: lastPre, chPct: (lastPre / prev - 1) * 100 } : undefined,
    post: lastPost ? { price: lastPost, chPct: (lastPost / regular - 1) * 100 } : undefined,
  };
}

async function chartExtended(symbol: string): Promise<ExtQuote | null> {
  const j = await getJson<ChartPP>(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1m&includePrePost=true`, 7000);
  return parseChartExtended(symbol, j);
}

const extCache = new Map<string, { at: number; q: ExtQuote }>();

export async function extendedQuotes(symbols: string[]): Promise<ExtQuote[]> {
  const now = Date.now();
  const out: ExtQuote[] = [];
  const miss: string[] = [];
  for (const s of symbols) {
    const c = extCache.get(s);
    if (c && now - c.at < 15_000) out.push(c.q);
    else miss.push(s);
  }
  if (miss.length) {
    let got: ExtQuote[] = [];
    try {
      got = await yahooExtended(miss);
    } catch {
      /* crumb blocked — per-symbol charts below */
    }
    const have = new Set(got.map((q) => q.symbol));
    const rest = miss.filter((s) => !have.has(s));
    if (rest.length) {
      const res = await mapLimit(rest.slice(0, 40), 6, chartExtended);
      res.forEach((r) => r.status === "fulfilled" && r.value && got.push(r.value));
    }
    for (const q of got) {
      extCache.set(q.symbol, { at: now, q });
      out.push(q);
    }
    if (extCache.size > 3000) extCache.clear();
  }
  return out;
}

/* ───────────── Earnings calendar ───────────── */

const NASDAQ_HEADERS = { Origin: "https://www.nasdaq.com", Referer: "https://www.nasdaq.com/", "Accept-Language": "en-US,en;q=0.9" };

/** "$1.23" → 1.23, "($0.12)" → -0.12, "N/A" → undefined */
export function money(s?: string | null): number | undefined {
  if (!s) return undefined;
  const neg = /^\(.*\)$/.test(s.trim()) || s.trim().startsWith("-");
  const v = Number(s.replace(/[^0-9.]/g, ""));
  if (!isFinite(v) || !/\d/.test(s)) return undefined;
  return neg ? -v : v;
}

interface NasdaqEarn {
  data?: { rows?: Record<string, string>[] | null } | null;
}

export function parseNasdaqEarnings(date: string, j: NasdaqEarn): EarningsItem[] {
  return (j.data?.rows ?? [])
    .filter((r) => r.symbol)
    .map((r) => ({
      symbol: r.symbol.trim().replace(/\./g, "-"),
      company: (r.name ?? "").trim(),
      date,
      time: /pre-market/i.test(r.time ?? "") ? "bmo" : /after-hours/i.test(r.time ?? "") ? "amc" : "unknown",
      marketCap: money(r.marketCap),
      epsEstimate: money(r.epsForecast),
      lastYearEps: money(r.lastYearEPS),
      numEstimates: Number(r.noOfEsts) || undefined,
      fiscalQuarter: r.fiscalQuarterEnding || undefined,
      source: "Nasdaq",
    }));
}

interface YahooViz {
  finance: { result?: { documents: { columns: { id: string }[]; rows: (string | number | null)[][] }[] }[] };
}

export function parseYahooEarnings(j: YahooViz): EarningsItem[] {
  const doc = j.finance.result?.[0]?.documents?.[0];
  if (!doc) return [];
  const ix = (id: string) => doc.columns.findIndex((c) => c.id === id);
  const c = { t: ix("ticker"), n: ix("companyshortname"), cap: ix("intradaymarketcap"), sd: ix("startdatetime"), tt: ix("startdatetimetype"), est: ix("epsestimate"), act: ix("epsactual"), sur: ix("epssurprisepct") };
  const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : undefined);
  return doc.rows
    .map((r) => {
      const iso = String(r[c.sd] ?? "");
      const ms = Date.parse(iso);
      if (!r[c.t] || !isFinite(ms)) return null;
      // NY calendar date + hour decide BMO/AMC when Yahoo says "time as specified"
      const ny = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(new Date(ms));
      const g = (k: string) => ny.find((x) => x.type === k)?.value ?? "";
      const tt = String(r[c.tt] ?? "").toUpperCase();
      const hour = Number(g("hour"));
      const time: EarningsItem["time"] = tt === "BMO" ? "bmo" : tt === "AMC" ? "amc" : tt === "TAS" ? (hour < 12 ? "bmo" : hour >= 16 ? "amc" : "unknown") : "unknown";
      return {
        symbol: String(r[c.t]),
        company: String(r[c.n] ?? ""),
        date: `${g("year")}-${g("month")}-${g("day")}`,
        time,
        marketCap: num(r[c.cap]),
        epsEstimate: num(r[c.est]),
        epsActual: num(r[c.act]),
        surprisePct: num(r[c.sur]),
        source: "Yahoo",
      } satisfies EarningsItem;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);
}

async function yahooEarnings(start: string, end: string): Promise<EarningsItem[]> {
  const { cookie, crumb } = await yahooCrumb();
  const body = {
    sortType: "DESC",
    entityIdType: "sp_earnings",
    sortField: "intradaymarketcap",
    includeFields: ["ticker", "companyshortname", "intradaymarketcap", "eventname", "startdatetime", "startdatetimetype", "epsestimate", "epsactual", "epssurprisepct"],
    size: 100,
    offset: 0,
    query: {
      operator: "AND",
      operands: [
        { operator: "EQ", operands: ["region", "us"] },
        { operator: "OR", operands: [{ operator: "EQ", operands: ["eventtype", "EAD"] }, { operator: "EQ", operands: ["eventtype", "ERA"] }] },
        { operator: "GTE", operands: ["startdatetime", start] },
        { operator: "LTE", operands: ["startdatetime", end] },
      ],
    },
  };
  const r = await fetch(`https://query1.finance.yahoo.com/v1/finance/visualization?lang=en-US&region=US&crumb=${encodeURIComponent(crumb)}`, {
    method: "POST",
    headers: { "User-Agent": UA, "Content-Type": "application/json", Accept: "application/json", cookie },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!r.ok) throw new Error(`Yahoo HTTP ${r.status}`);
  return parseYahooEarnings((await r.json()) as YahooViz);
}

let earnCache: { at: number; key: string; v: { items: EarningsItem[]; sources: string[]; errors: string[] } } | null = null;

/** Earnings for the given NY trading days: Nasdaq calendar per day, Yahoo (sp_earnings) to fill gaps. */
export async function earningsCalendar(days: string[]) {
  const key = days.join(",");
  if (earnCache && earnCache.key === key && Date.now() - earnCache.at < 20 * 60_000) return earnCache.v;
  const errors: string[] = [];
  const sources: string[] = [];
  const map = new Map<string, EarningsItem>();
  const nas = await mapLimit(days, 3, (d) => getJson<NasdaqEarn>(`https://api.nasdaq.com/api/calendar/earnings?date=${d}`, 9000, NASDAQ_HEADERS).then((j) => parseNasdaqEarnings(d, j)));
  const nasOk = nas.filter((r) => r.status === "fulfilled") as PromiseFulfilledResult<EarningsItem[]>[];
  if (nasOk.length) sources.push("Nasdaq");
  else errors.push("Nasdaq: недоступен");
  nasOk.forEach((r) => r.value.forEach((e) => map.set(`${e.symbol}|${e.date}`, e)));
  try {
    const y = await yahooEarnings(days[0], `${days[days.length - 1]}T23:59:59`);
    if (y.length) sources.push("Yahoo");
    for (const e of y) {
      const k = `${e.symbol}|${e.date}`;
      const cur = map.get(k);
      // Yahoo adds reported EPS / surprise; Nasdaq keeps estimates, last-year EPS and timing
      map.set(k, cur ? { ...cur, epsActual: e.epsActual ?? cur.epsActual, surprisePct: e.surprisePct ?? cur.surprisePct, marketCap: cur.marketCap ?? e.marketCap, time: cur.time === "unknown" ? e.time : cur.time } : e);
    }
  } catch (e) {
    errors.push(`Yahoo: ${(e as Error).message}`);
  }
  const v = { items: [...map.values()].sort((a, b) => a.date.localeCompare(b.date) || (b.marketCap ?? 0) - (a.marketCap ?? 0)), sources, errors };
  if (v.items.length) earnCache = { at: Date.now(), key, v };
  return v;
}

