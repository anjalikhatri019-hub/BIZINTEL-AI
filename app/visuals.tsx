"use client";
import { useState, useEffect, useId, useRef } from "react";
import {
  ChartNoAxesCombined,
  ShoppingBag,
  Wallet,
  Layers3,
  Coins,
  TrendingUp,
  TrendingDown,
  Activity,
  ChartColumnBig,
} from "lucide-react";
import {
  type Analysis,
  type Sheet,
  type Config,
  fmt,
  money,
  metricName,
  pct,
} from "../lib/analytics";

export function Wave() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    function paint() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = w * scale;
      canvas.height = h * scale;
      ctx.scale(scale, scale);
      let seed = 941;
      const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      for (const [x, c] of [
        [0, "#7767ff"],
        [0.23, "#5e49ff"],
        [0.42, "#237fff"],
        [0.59, "#42d5ff"],
        [0.8, "#644aff"],
        [1, "#985fff"],
      ] as const)
        grad.addColorStop(x, c);
      const height = (x: number, z: number) =>
        h *
        (0.83 +
          0.065 * Math.sin(16 * x + z * 4.4) -
          0.3 * Math.exp(-(((x - 0.542 - z * 0.13) / 0.126) ** 2)) +
          0.25 * z +
          0.085 * Math.cos(x * 9.9 - z * 4) +
          0.1 * Math.sin(19 * x - 3 * z));
      ctx.globalCompositeOperation = "lighter";
      ctx.strokeStyle = grad;
      ctx.fillStyle = grad;
      for (let i = 0; i < 550; i++) {
        const x = random(),
          y = random(),
          r = random();
        ctx.globalAlpha = 0.45 * r;
        ctx.fillRect(w * x, h * y, r * 1.7, r * 1.7);
      }
      for (let j = 0; j < 77; j++) {
        const z = j / 76;
        ctx.globalAlpha = 0.12 + 0.6 * (1 - z) ** 2;
        for (let i = 0; i < w + 6; i += 6) {
          const x = i / w;
          const y = height(x, z);
          const r =
            (0.36 + 0.68 * Math.sin(z * 15 + x * 7) ** 2) *
            (0.55 + 0.6 * random());
          ctx.beginPath();
          ctx.arc(i, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let j = 0; j < 43; j++) {
        const z = j / 42;
        ctx.globalAlpha = 0.06 + 0.21 * (1 - z) ** 3;
        ctx.lineWidth = j === 0 ? 1.7 : 0.6;
        ctx.beginPath();
        for (let i = 0; i <= w + 4; i += 3) {
          const x = i / w,
            y =
              h *
              (0.83 +
                0.094 * Math.sin(12 * x + 4.6 * z) -
                0.29 * Math.exp(-(((x - 0.531 - 0.085 * z) / 0.119) ** 2)) +
                0.22 * z -
                0.095 * Math.cos(12 * x + z * 4.5));
          if (i === 0) ctx.moveTo(i, y);
          else ctx.lineTo(i, y);
        }
        ctx.stroke();
      }
    }
    const ro = new ResizeObserver(paint);
    ro.observe(canvas);
    paint();
    return () => ro.disconnect();
  }, []);
  return <canvas className="wave" aria-hidden ref={ref} />;
}

export const palette = [
  "#528fff",
  "#23d0bb",
  "#a583ff",
  "#ffb263",
  "#ed72a8",
  "#778aa8",
];
const path = (points: [number, number][]) =>
  points
    .map(([x, y], i) => {
      if (!i) return "M" + x + " " + y;
      const [px, py] = points[i - 1],
        c = (x - px) * 0.4;
      return (
        "C" + (px + c) + " " + py + " " + (x - c) + " " + y + " " + x + " " + y
      );
    })
    .join(" ");
export function Spark({ values, color }: { values: number[]; color: string }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const min = Math.min(...values),
    span = Math.max(...values) - min;
  const d = path(
    values.map((v, i) => [
      (i * 92) / (values.length - 1),
      span ? 34 - ((v - min) * 29) / span : 20,
    ]),
  );
  return (
    <svg
      className="spark"
      viewBox="-1 0 94 44"
      aria-hidden
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".32" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + " L92 44 H0Z"} fill={"url(#" + id + ")"} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="2.2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}

export type Plot = { label: string; full: string; v: number; alt?: number };
export function Trend({
  points,
  unit,
  divide,
  alternate,
  primary,
  onSelect,
}: {
  points: Plot[];
  unit: string;
  divide?: number;
  alternate?: string;
  primary: string;
  onSelect?: (point: Plot) => void;
}) {
  const [at, set] = useState<number | null>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (!points.length)
    return <p className="empty">No observations in this period.</p>;
  const all = points.flatMap((p) =>
    p.alt !== undefined ? [p.v, p.alt] : [p.v],
  );
  const min = Math.min(...all, 0),
    max = Math.max(...all, 0),
    gap = max - min || 1;
  const decade = Math.pow(10, Math.floor(Math.log10(gap / 4)));
  const step =
    ([1, 1.25, 1.5, 2, 2.5, 3, 4, 5, 6, 7.5, 8, 10].find(
      (v) => v * decade >= gap / 4,
    ) ?? 10) * decade;
  const hi = min < 0 ? max + gap * 0.06 : step * 4,
    lo = min < 0 ? min - gap * 0.08 : 0;
  const x = (i: number) =>
    points.length === 1 ? 330 : (660 * i) / (points.length - 1);
  const coords = (key: "v" | "alt") =>
    points.map((p, i): [number, number] => [
      x(i),
      (200 * (hi - (p[key] ?? 0))) / (hi - lo),
    ]);
  const pts = coords("v"),
    cut = divide ?? pts.length - 1;
  const main = path(pts.slice(0, cut + 1));
  const p = at === null ? null : points[at];
  const n = points.length;
  return (
    <div
      className="plot"
      aria-label={primary + " chart"}
      onMouseLeave={() => set(null)}
    >
      {[0, 1, 2, 3, 4].map((i) => (
        <div className="gridline" key={i} style={{ top: i * 25 + "%" }}>
          <span>{money(hi - ((hi - lo) * i) / 4, unit, true)}</span>
        </div>
      ))}
      <svg preserveAspectRatio="none" viewBox="0 0 660 200">
        <defs>
          <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
            <stop stopColor={palette[0]} stopOpacity=".33" />
            <stop offset="100%" stopColor={palette[0]} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={main + " L" + x(cut) + " 200 L" + x(0) + " 200 Z"}
          fill={"url(#" + id + ")"}
        />
        <path
          d={main}
          fill="none"
          stroke={palette[0]}
          strokeWidth="2.7"
          vectorEffect="non-scaling-stroke"
        />
        {alternate && (
          <path
            d={path(coords("alt"))}
            fill="none"
            stroke={palette[1]}
            strokeWidth="2.2"
            vectorEffect="non-scaling-stroke"
          />
        )}
        {divide !== undefined && (
          <path
            d={path(pts.slice(cut))}
            fill="none"
            stroke={palette[2]}
            strokeWidth="2.7"
            strokeDasharray="6 4"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>
      {points.map((item, i) => (
        <div
          className="target"
          style={{
            left: x(i) / 6.6 + "%",
            width: 90 / Math.max(1, n - 1) + "%",
          }}
          key={i}
          onMouseEnter={() => set(i)}
          role="button"
          tabIndex={0}
          aria-label={`${item.full}: ${money(item.v, unit)}${onSelect ? ". Show transactions" : ""}`}
          onFocus={() => set(i)}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); set(i); onSelect?.(item); } }}
          onClick={() => { set(i); onSelect?.(item); }}
        >
          {(i === at || i === n - 1 || (divide !== undefined && i >= cut)) && (
            <b
              style={{
                top: pts[i][1] / 2 + "%",
                background: i > cut ? palette[2] : palette[0],
              }}
            />
          )}
          {(i % Math.ceil(n / 7) === 0 || (i === n - 1 && n < 8)) && (
            <span className="tick">{item.label}</span>
          )}
        </div>
      ))}
      {p && at !== null && (
        <div
          className="tooltip"
          style={{ left: Math.max(12, Math.min(88, x(at) / 6.6)) + "%" }}
        >
          <small>{p.full}</small>
          <b>
            {at > cut ? "Forecast" : primary} {money(p.v, unit)}
          </b>
          {alternate && (
            <b>
              {alternate} {money(p.alt ?? 0, unit)}
            </b>
          )}
        </div>
      )}
    </div>
  );
}

export function Legend({ items }: { items: string[] }) {
  return (
    <div className="legend">
      {items.map(
        (x, i) =>
          x && (
            <span key={i}>
              <i style={{ background: palette[i] }} />
              {x}
            </span>
          ),
      )}
    </div>
  );
}

export function KPIs({
  s,
  c,
  a,
  missing,
  dupes,
}: {
  s: Sheet;
  c: Config;
  a: Analysis;
  missing: number;
  dupes: number;
}) {
  const value = metricName(s, c),
    order = c.order >= 0,
    stats = a.stats;
  const cards =
    c.value === -1
      ? [
          { name: "Total records", v: a.rows.length, icon: Layers3 },
          { name: "Columns", v: s.headers.length, icon: ChartColumnBig },
          { name: "Missing cells", v: missing, icon: Activity },
          { name: "Duplicate rows", v: dupes, icon: Layers3 },
        ]
      : [
          {
            name: "Total " + value.toLowerCase(),
            v: stats.total,
            key: "total",
            icon: Wallet,
          },
          c.cost >= 0
            ? {
                name: "Gross profit",
                v: stats.profit,
                key: "profit",
                icon: ChartNoAxesCombined,
              }
            : { name: "Non-blank values", v: stats.valid, icon: Activity },
          {
            name: order ? "Total orders" : "Total records",
            v: stats.count,
            key: "count",
            icon: ShoppingBag,
          },
          {
            name: order ? "Avg. order value" : "Average " + value.toLowerCase(),
            v: stats.avg,
            key: "avg",
            icon: Coins,
          },
        ];
  return (
    <div className="kpis">
      {cards.map((item, i) => {
        const Icon = item.icon;
        const key = ("key" in item ? item.key : undefined) as
          | "total"
          | "profit"
          | "count"
          | "avg"
          | undefined;
        const delta = key && a.prior.length ? pct(item.v, a.was[key]) : null;
        const color = [palette[0], palette[1], palette[2], palette[3]][i];
        const unit = key && key !== "count" ? c.unit : "";
        return (
          <section key={i} className="kpi panel">
            <div className="metricname">
              <Icon size={18} color={color} />
              {item.name}
            </div>
            <div className="metricval" title={money(item.v, unit)}>
              {money(item.v, unit, Math.abs(item.v) > 9999999)}
            </div>
            <div className="compare">
              {delta !== null ? (
                <>
                  <b className={delta >= 0 ? "positive" : "negative"}>
                    {delta >= 0 ? (
                      <TrendingUp size={15} />
                    ) : (
                      <TrendingDown size={15} />
                    )}
                    {fmt(Math.abs(delta), 1)}%
                  </b>
                  <span>{c.time === "custom" ? "vs previous equal period" : `vs prior ${c.time} mo`}</span>
                </>
              ) : (
                <span>{a.periodTitle}</span>
              )}
            </div>
            {key && a.series.length > 1 && (
              <Spark values={a.series.map((p) => p[key])} color={color} />
            )}
          </section>
        );
      })}
    </div>
  );
}

export function Breakdown({
  a,
  s,
  c,
  filter,
}: {
  a: Analysis;
  s: Sheet;
  c: Config;
  filter: (v: string) => void;
}) {
  const groups = a.ranking.slice(0, 5);
  if (a.ranking.length > 5)
    groups.push([
      "Other groups",
      a.ranking.slice(5).reduce((n, v) => n + v[1], 0),
    ]);
  const positive = a.ranking.every((v) => v[1] >= 0) && a.stats.total > 0;
  let acc = 0;
  const fill = groups
    .map((g, i) => {
      const old = acc;
      acc += (100 * g[1]) / (a.stats.total || 1);
      return palette[i] + " " + old + "% " + acc + "%";
    })
    .join(",");
  return (
    <section className="panel block breakdown">
      <h3>
        {metricName(s, c)} by {s.headers[c.group]?.toLowerCase() || "group"}
      </h3>
      <div className="breakbody">
        {positive && (
          <div
            className="ring"
            style={{ background: "conic-gradient(" + fill + ")" }}
          >
            <div>
              <small>Total</small>
              <b>{money(a.stats.total, c.unit, true)}</b>
            </div>
          </div>
        )}
        <div className="ranking">
          {groups.map(([name, val], i) => (
            <button
              key={i}
              disabled={i === 5 || c.group < 0}
              title={name + " · " + money(val, c.unit)}
              onClick={() => filter(c.filter ? "" : name)}
            >
              <i style={{ background: palette[i] }} />
              <span>{name}</span>
              <b>
                {positive
                  ? fmt((100 * val) / a.stats.total, 1) + "%"
                  : money(val, c.unit, true)}
              </b>
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
