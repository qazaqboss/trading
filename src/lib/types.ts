export type AssetClass = "index" | "crypto" | "commodity" | "macro" | "stock";

export interface AssetDef {
  symbol: string; // Yahoo Finance symbol
  ticker: string; // short display ticker
  name: string;
  cls: AssetClass;
  sector?: string;
  tv?: string; // TradingView symbol for the interactive chart
}

export interface Bar {
  t: string; // YYYY-MM-DD
  c: number;
}

export interface Metrics {
  price: number;
  ch1d: number;
  ch1w: number;
  ch1m: number;
  ch3m: number;
  chYtd: number;
  ch1y: number;
  high52: number;
  low52: number;
  fromHigh: number; // % below 52w high (negative)
  rsi14: number;
  sma20: number;
  sma50: number;
  sma200: number;
  vol30: number; // annualized volatility, %
  atr: number; // average absolute daily move, price units
  cross: "golden" | "death" | null; // SMA50/200 cross in the last 15 sessions
  trend: "up" | "down" | "flat";
  score: number; // -100..100 composite technical score
}

export interface Asset extends AssetDef {
  history: Bar[];
  m: Metrics;
}

export type Direction = "LONG" | "SHORT" | "WATCH";

export interface Idea {
  id: string;
  symbol: string;
  ticker: string;
  name: string;
  cls: AssetClass;
  direction: Direction;
  setup: string;
  confidence: number; // 0..100
  horizon: string;
  entry: number;
  stop: number;
  target: number;
  rr: number;
  reasons: string[];
}

export interface Regime {
  score: number; // -100 (risk-off) .. 100 (risk-on)
  label: string;
  notes: string[];
}

export interface FearGreed {
  value: number;
  label: string;
  history: number[];
}

export interface MarketPayload {
  updatedAt: string;
  source: "live" | "demo";
  errors: string[];
  assets: Asset[];
  ideas: Idea[];
  regime: Regime;
  correlation: { labels: string[]; matrix: number[][] };
  fearGreed: FearGreed | null;
}

export interface LiveQuote {
  symbol: string;
  price: number;
  prevClose: number;
  chPct: number;
  time: number; // unix seconds
  name?: string;
  spark?: number[]; // intraday closes
}

export interface Mover {
  symbol: string;
  name: string;
  price: number;
  chPct: number;
  volume: number;
  marketCap: number;
}

export type Timeframe = "1m" | "5m" | "15m" | "1h" | "1d" | "1wk";

export interface Candle {
  t: number; // unix seconds (bar open)
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

export interface CandlesPayload {
  symbol: string;
  tf: Timeframe;
  name?: string;
  source: "yahoo" | "binance" | "demo";
  candles: Candle[];
}

export interface NewsItem {
  id: string;
  title: string;
  url: string;
  source: string;
  time: number; // unix seconds
  tickers?: string[];
}

export interface Fundamentals {
  symbol: string;
  source: "finviz" | "yahoo" | "demo";
  name?: string;
  sector?: string;
  industry?: string;
  country?: string;
  exchange?: string;
  fields: Record<string, string>; // Finviz snapshot labels → raw display values
  news: NewsItem[];
  updatedAt: string;
}

export interface IpoItem {
  symbol?: string;
  company: string;
  exchange?: string;
  date?: string; // YYYY-MM-DD (expected, priced or filed)
  status: "upcoming" | "priced" | "filed" | "withdrawn";
  priceLow?: number;
  priceHigh?: number;
  price?: number; // final offer price
  shares?: number;
  dealSize?: number; // USD
  source: string;
}

/** Row from the rreichel3/US-Stock-Symbols nightly snapshot. */
export interface GhStock {
  symbol: string;
  name: string;
  exchange: string;
  sector?: string;
  industry?: string;
  country?: string;
  ipoYear?: number;
  marketCap?: number;
  last?: number;
  pct?: number;
  volume?: number;
}

export interface ExtQuote {
  symbol: string;
  name?: string;
  state?: string; // Yahoo marketState: PRE, REGULAR, POST, POSTPOST, PREPRE, CLOSED
  regular: number; // last regular-session price
  prevClose: number;
  pre?: { price: number; chPct: number };
  post?: { price: number; chPct: number };
}

export interface EarningsItem {
  symbol: string;
  company: string;
  date: string; // YYYY-MM-DD (ET)
  time: "bmo" | "amc" | "unknown"; // before market open / after market close
  marketCap?: number;
  epsEstimate?: number;
  epsActual?: number;
  surprisePct?: number;
  lastYearEps?: number;
  numEstimates?: number;
  fiscalQuarter?: string;
  source: string;
}
