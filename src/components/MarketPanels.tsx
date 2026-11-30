"use client";

import { useEffect, useMemo, useState } from "react";
import { fmtBig, fmtNum, fmtPrice } from "@/lib/format";
import { marketSchedule, type UsSession } from "@/lib/ta";
import type { EarningsItem, ExtQuote } from "@/lib/types";
import { Change, LivePrice, Pill, SectionTitle, Segmented } from "./ui";

/* ───────────── clocks & formatting ───────────── */

export function useNowSec(ms = 1000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const t = setTimeout(tick, 0);
    const id = setInterval(tick, ms);
    return () => {
      clearTimeout(t);
      clearInterval(id);
    };
  }, [ms]);
  return now;
}

export function countdown(sec: number): string {
  if (sec <= 0) return "0с";
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (d) return `${d}д ${h}ч ${String(m).padStart(2, "0")}м`;
  if (h) return `${h}ч ${String(m).padStart(2, "0")}м ${String(s).padStart(2, "0")}с`;
  return `${m}м ${String(s).padStart(2, "0")}с`;
}

const fmtT = (sec: number, tz?: string) => new Date(sec * 1000).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", timeZone: tz });
const fmtDayRu = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("ru-RU", { weekday: "short", day: "numeric", month: "short" });

const SESSION_UI: Record<UsSession, { label: string; tone: "up" | "warn" | "neutral" }> = {
  pre: { label: "Премаркет", tone: "warn" },
  open: { label: "Основная сессия", tone: "up" },
  post: { label: "Постмаркет", tone: "warn" },
  closed: { label: "Биржа закрыта", tone: "neutral" },
};

/* ───────────── Market clock ───────────── */

export function MarketClock({ compact = false }: { compact?: boolean }) {
  const now = useNowSec(1000);
  const sch = useMemo(() => (now ? marketSchedule(now) : null), [now]);
  if (!now || !sch) return <div className={compact ? "h-6" : "card h-28"} />;
  const ui = SESSION_UI[sch.session];
  const localTz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const left = sch.next.at - now;

  if (compact) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="text-faint">Нью-Йорк</span>
        <span className="tnum text-brand">{new Date(now * 1000).toLocaleTimeString("ru-RU", { timeZone: "America/New_York" })}</span>
        <Pill tone={ui.tone}>{ui.label}</Pill>
        <span className="text-muted">
          {sch.next.label} <b className="tnum text-ink">{countdown(left)}</b>
        </span>
        {sch.session !== "open" && sch.next.label !== "до открытия" && (
          <span className="text-muted">
            до открытия <b className="tnum text-ink">{countdown(sch.nextOpen - now)}</b>
          </span>
        )}
      </div>
    );
  }

  // day timeline 04:00–20:00 ET
  const span = sch.postClose - sch.preOpen;
  const pct = (t: number) => Math.max(0, Math.min(100, ((t - sch.preOpen) / span) * 100));
  const inDay = now >= sch.preOpen && now <= sch.postClose;
  const segs = [
    { from: sch.preOpen, to: sch.open, label: "Премаркет", cls: "bg-warn/40" },
    { from: sch.open, to: sch.close, label: "Торги", cls: "bg-up/50" },
    { from: sch.close, to: sch.postClose, label: "Постмаркет", cls: "bg-neon-purple/50" },
  ];

  return (
    <section className="card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={ui.tone}>
              {sch.session === "open" ? "● " : ""}
              {ui.label}
            </Pill>
            {sch.early && <Pill tone="warn">сокращённый день</Pill>}
          </div>
          <div className="mt-2 text-xs text-muted">{sch.next.label}</div>
          <div className="tnum text-3xl font-bold text-brand">{countdown(left)}</div>
          {sch.next.label !== "до открытия" && sch.session !== "open" && (
            <div className="mt-1 text-xs text-muted">
              до открытия основной сессии: <b className="tnum text-ink">{countdown(sch.nextOpen - now)}</b>
            </div>
          )}
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
          <span className="text-faint">Нью-Йорк</span>
          <span className="tnum text-right text-ink">{new Date(now * 1000).toLocaleTimeString("ru-RU", { timeZone: "America/New_York" })}</span>
          <span className="text-faint">У вас ({localTz.split("/").pop()?.replace("_", " ")})</span>
          <span className="tnum text-right text-ink">{new Date(now * 1000).toLocaleTimeString("ru-RU")}</span>
          <span className="text-faint">Торговый день</span>
          <span className="text-right text-ink">{fmtDayRu(sch.day)}</span>
        </div>
      </div>

      <div className="mt-4">
        <div className="relative flex h-3 overflow-hidden rounded-[2px] bg-white/5">
          {segs.map((s) => (
            <div key={s.label} className={s.cls} style={{ width: `${pct(s.to) - pct(s.from)}%` }} title={s.label} />
          ))}
          {inDay && <div className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_#fff]" style={{ left: `${pct(now)}%` }} />}
        </div>
        <div className="mt-2 grid grid-cols-3 gap-2 text-[11px]">
          {segs.map((s) => (
            <div key={s.label}>
              <div className="font-semibold text-ink">{s.label}</div>
              <div className="tnum text-muted">
                {fmtT(s.from, "America/New_York")}–{fmtT(s.to, "America/New_York")} NY
              </div>
              <div className="tnum text-faint">
                {fmtT(s.from)}–{fmtT(s.to)} у вас
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-faint">
        {sch.todayNote && <span className="text-warn">{sch.todayNote}</span>}
        <span>
          Ближайшие праздники NYSE: {sch.upcomingHolidays.map((h) => `${fmtDayRu(h.date)} — ${h.name}`).join(" · ")}
        </span>
      </div>
    </section>
  );
}

/* ───────────── pre / post market ───────────── */

export function useExtended(symbols: string[], ms = 15_000) {
  const [data, setData] = useState<{ items: Record<string, ExtQuote>; source: string | null }>({ items: {}, source: null });
  const key = useMemo(() => [...new Set(symbols)].filter((s) => /^[A-Z0-9.\-]{1,10}$/.test(s)).sort().join(","), [symbols]);
  useEffect(() => {
    if (!key) return;
    let alive = true;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await fetch(`/api/extended?symbols=${encodeURIComponent(key)}`, { cache: "no-store" });
        const j = (await r.json()) as { items: ExtQuote[]; source?: string };
        if (alive) setData({ items: Object.fromEntries(j.items.map((q) => [q.symbol, q])), source: j.source ?? null });
      } catch {
        /* keep last */
      }
    };
    const t = setTimeout(load, 0);
    const id = setInterval(load, ms);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(id);
    };
  }, [key, ms]);
  return data;
}

/** The extended-hours quote that matters right now: pre-market before the open, after-hours after the close. */
export function relevantExt(q: ExtQuote | undefined, session: UsSession | null): { kind: "pre" | "post"; price: number; chPct: number } | null {
  if (!q || !session || session === "open") return null;
  if (session === "pre") return q.pre ? { kind: "pre", ...q.pre } : null;
  return q.post ? { kind: "post", ...q.post } : q.pre ? { kind: "pre", ...q.pre } : null;
}

export function ExtendedPanel({
  symbols,
  ext,
  session,
  onOpen,
  mine,
}: {
  symbols: string[];
  ext: Record<string, ExtQuote>;
  session: UsSession | null;
  onOpen: (s: string) => void;
  mine: string[];
}) {
  const [kind, setKind] = useState<"auto" | "pre" | "post">("auto");
  const k: "pre" | "post" = kind !== "auto" ? kind : session === "pre" || session === "open" ? "pre" : "post";
  const [all, setAll] = useState(false);
  const mineSet = new Set(mine);
  const rows = [...new Set(symbols)]
    .map((s) => ext[s])
    .filter((q): q is ExtQuote => !!q && !!q[k])
    .sort((a, b) => Math.abs(b[k]!.chPct) - Math.abs(a[k]!.chPct));
  const list = all ? rows : rows.slice(0, 12);
  return (
    <section className="card p-5">
      <SectionTitle
        title={k === "pre" ? "Премаркет" : "Постмаркет"}
        subtitle={
          k === "pre"
            ? "Торги 04:00–09:30 NY · изменение к вчерашнему закрытию · обновление 15 с"
            : "Торги 16:00–20:00 NY · изменение к закрытию основной сессии · обновление 15 с"
        }
        right={
          <Segmented
            value={kind}
            onChange={setKind}
            options={[
              { value: "auto", label: "Авто" },
              { value: "pre", label: "Пре" },
              { value: "post", label: "Пост" },
            ]}
          />
        }
      />
      {rows.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          {k === "pre" ? "Данных премаркета пока нет — он начинается в 04:00 по Нью-Йорку." : "Данных постмаркета пока нет — он начинается в 16:00 по Нью-Йорку."}
        </p>
      ) : (
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-muted">
            <tr className="border-b border-line">
              <th className="py-2 font-medium">Тикер</th>
              <th className="py-2 text-right font-medium">{k === "pre" ? "Вчера" : "Закрытие"}</th>
              <th className="py-2 text-right font-medium">{k === "pre" ? "Премаркет" : "Постмаркет"}</th>
              <th className="py-2 text-right font-medium">Изм.</th>
            </tr>
          </thead>
          <tbody>
            {list.map((q) => (
              <tr key={q.symbol} onClick={() => onOpen(q.symbol)} className="cursor-pointer border-b border-line/50 hover:bg-white/[0.03]">
                <td className="py-1.5">
                  <span className="font-semibold text-brand">{q.symbol}</span>
                  {mineSet.has(q.symbol) && <span className="ml-1 text-warn">★</span>}
                  {q.name && <div className="max-w-[120px] truncate text-[11px] text-faint sm:max-w-[220px]">{q.name}</div>}
                </td>
                <td className="tnum py-1.5 text-right text-muted">{fmtPrice(k === "pre" ? q.prevClose : q.regular)}</td>
                <td className="py-1.5 text-right">
                  <LivePrice value={q[k]!.price} />
                </td>
                <td className="py-1.5 text-right">
                  <Change v={q[k]!.chPct} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {rows.length > 12 && (
        <div className="mt-2 text-center">
          <button onClick={() => setAll((v) => !v)} className="text-xs text-brand hover:text-ink">
            {all ? "Свернуть" : `Показать все (${rows.length})`}
          </button>
        </div>
      )}
    </section>
  );
}

/* ───────────── earnings ───────────── */

interface EarningsPayload {
  days: string[];
  items: EarningsItem[];
  sources: string[];
  errors: string[];
}

export function useEarnings() {
  const [data, setData] = useState<EarningsPayload | null>(null);
  useEffect(() => {
    let alive = true;
    const load = () =>
      fetch("/api/earnings?days=5")
        .then((r) => r.json() as Promise<EarningsPayload>)
        .then((j) => alive && setData(j))
        .catch(() => {});
    const t = setTimeout(load, 0);
    const id = setInterval(load, 10 * 60_000);
    return () => {
      alive = false;
      clearTimeout(t);
      clearInterval(id);
    };
  }, []);
  return data;
}

const TIME_UI: Record<EarningsItem["time"], { label: string; icon: string }> = {
  bmo: { label: "До открытия", icon: "☀" },
  amc: { label: "После закрытия", icon: "☾" },
  unknown: { label: "Время не указано", icon: "•" },
};

/** "Earnings today after the close" chip for a single ticker. */
export function EarningsBadge({ symbol, data }: { symbol: string; data: EarningsPayload | null }) {
  const e = data?.items.find((i) => i.symbol === symbol);
  if (!e || !data) return null;
  const idx = data.days.indexOf(e.date);
  const when = idx === 0 ? "сегодня" : idx === 1 ? "завтра" : fmtDayRu(e.date);
  return (
    <Pill tone="warn">
      ⚠ отчёт {when} · {TIME_UI[e.time].label.toLowerCase()}
      {e.epsEstimate != null ? ` · EPS прогноз ${fmtNum(e.epsEstimate, 2)}` : ""}
    </Pill>
  );
}

export function EarningsPanel({ onOpen, mine, data }: { onOpen: (s: string) => void; mine: string[]; data: EarningsPayload | null }) {
  const [tab, setTab] = useState<"0" | "1" | "week" | "mine">("0");
  const [all, setAll] = useState(false);
  const mineSet = new Set(mine);
  const items = !data
    ? []
    : tab === "mine"
      ? data.items.filter((i) => mineSet.has(i.symbol))
      : tab === "week"
        ? data.items
        : data.items.filter((i) => i.date === data.days[Number(tab)]);
  const sorted = [...items].sort((a, b) => Number(mineSet.has(b.symbol)) - Number(mineSet.has(a.symbol)) || (b.marketCap ?? 0) - (a.marketCap ?? 0));
  const limit = all ? 200 : 15;
  const groups = (["bmo", "amc", "unknown"] as const)
    .map((t) => ({ t, rows: sorted.filter((i) => i.time === t) }))
    .filter((g) => g.rows.length);
  let shown = 0;

  return (
    <section className="card p-5">
      <SectionTitle
        title="Отчётности (earnings)"
        subtitle={data ? `${data.items.length} компаний на 5 торговых дней · ${data.sources.join(" + ") || "источник недоступен"}` : "Загрузка…"}
        right={
          <Segmented
            value={tab}
            onChange={(v) => (setTab(v), setAll(false))}
            options={[
              { value: "0", label: data ? `Сегодня · ${fmtDayRu(data.days[0])}` : "Сегодня" },
              { value: "1", label: "Завтра" },
              { value: "week", label: "Неделя" },
              { value: "mine", label: "★ Мои" },
            ]}
          />
        }
      />
      {!data ? (
        <p className="py-6 text-center text-sm text-muted">&gt; загрузка календаря отчётов…</p>
      ) : sorted.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted">
          {tab === "mine" ? "Ваши акции в ближайшие 5 торговых дней не отчитываются." : data.items.length ? "В этот день отчётов нет." : `Календарь сейчас недоступен${data.errors[0] ? ` (${data.errors[0]})` : ""}.`}
        </p>
      ) : (
        <div className="space-y-3">
          {groups.map((g) => {
            const rows = g.rows.slice(0, Math.max(0, limit - shown));
            shown += rows.length;
            if (!rows.length) return null;
            return (
              <div key={g.t}>
                <div className="mb-1 text-[11px] tracking-[0.15em] text-neon-pink uppercase">
                  {TIME_UI[g.t].icon} {TIME_UI[g.t].label} · {g.rows.length}
                </div>
                <table className="w-full text-sm">
                  <thead className="text-left text-[11px] text-faint">
                    <tr>
                      <th className="py-1 font-medium">Компания</th>
                      {tab === "week" || tab === "mine" ? <th className="py-1 font-medium">Дата</th> : null}
                      <th className="hidden py-1 text-right font-medium sm:table-cell">Кап.</th>
                      <th className="py-1 text-right font-medium">EPS прогноз</th>
                      <th className="py-1 text-right font-medium">Факт</th>
                      <th className="hidden py-1 text-right font-medium sm:table-cell">Год назад</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((e) => (
                      <tr key={`${e.symbol}-${e.date}`} onClick={() => onOpen(e.symbol)} className="cursor-pointer border-t border-line/50 hover:bg-white/[0.03]">
                        <td className="py-1.5">
                          <span className="font-semibold text-brand">{e.symbol}</span>
                          {mineSet.has(e.symbol) && <span className="ml-1 text-warn">★</span>}
                          <div className="max-w-[130px] truncate text-[11px] text-faint sm:max-w-[240px]">{e.company}</div>
                        </td>
                        {tab === "week" || tab === "mine" ? <td className="py-1.5 text-xs whitespace-nowrap text-muted">{fmtDayRu(e.date)}</td> : null}
                        <td className="tnum hidden py-1.5 text-right text-muted sm:table-cell">{e.marketCap ? fmtBig(e.marketCap, "$") : "—"}</td>
                        <td className="tnum py-1.5 text-right text-ink">{e.epsEstimate != null ? fmtNum(e.epsEstimate, 2) : "—"}</td>
                        <td className="tnum py-1.5 text-right">
                          {e.epsActual != null ? (
                            <span className={e.epsEstimate != null && e.epsActual >= e.epsEstimate ? "text-up" : "text-down"}>
                              {fmtNum(e.epsActual, 2)}
                              {e.surprisePct != null && <span className="ml-1 text-[10px]">({e.surprisePct > 0 ? "+" : ""}{fmtNum(e.surprisePct, 1)}%)</span>}
                            </span>
                          ) : (
                            <span className="text-faint">ждём</span>
                          )}
                        </td>
                        <td className="tnum hidden py-1.5 text-right text-muted sm:table-cell">{e.lastYearEps != null ? fmtNum(e.lastYearEps, 2) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
        </div>
      )}
      {sorted.length > 15 && (
        <div className="mt-2 text-center">
          <button onClick={() => setAll((v) => !v)} className="text-xs text-brand hover:text-ink">
            {all ? "Свернуть" : `Показать все (${sorted.length})`}
          </button>
        </div>
      )}
    </section>
  );
}
