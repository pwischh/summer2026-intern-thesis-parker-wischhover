"use client";

import { useMemo } from "react";
import type { MonthlyDataPoint } from "@/lib/types/Stats";

const REGIME_COLORS: Record<string, string> = {
  "Pre-COVID": "oklch(60% 0.01 250)",
  "COVID crash & recovery": "oklch(58% 0.19 25)",
  "Energy spike": "oklch(65% 0.17 60)",
  "Russia/Ukraine & IRA": "oklch(55% 0.15 300)",
  "Post-IRA normalization": "oklch(55% 0.13 170)",
};

export type ScatterMode = "commodity" | "market" | "rate";

const MODE_CONFIG: Record<ScatterMode, {
  xField: keyof MonthlyDataPoint;
  xLabel: string;
  xFmt: (v: number) => string;
}> = {
  commodity: { xField: "brent_pct_change", xLabel: "Brent change",         xFmt: (v) => `${(v * 100).toFixed(0)}%` },
  market:    { xField: "mkt_excess_return", xLabel: "Market excess return", xFmt: (v) => `${(v * 100).toFixed(0)}%` },
  rate:      { xField: "d_rate_10y",        xLabel: "Rate move",            xFmt: (v) => `${v.toFixed(2)}%` },
};

const Y_FMT = (v: number) => `${(v * 100).toFixed(0)}%`;

function niceTicks(lo: number, hi: number, target = 5): number[] {
  const range = hi - lo;
  if (range === 0) return [lo];
  const rawStep = range / target;
  const mag = Math.pow(10, Math.floor(Math.log10(Math.abs(rawStep))));
  const norm = rawStep / mag;
  const step = norm < 1.5 ? mag : norm < 3 ? 2 * mag : norm < 7 ? 5 * mag : 10 * mag;
  const start = Math.ceil(lo / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let i = 0; ; i++) {
    const v = Math.round((start + i * step) / step) * step;
    if (v > hi + step * 0.01) break;
    ticks.push(v);
  }
  return ticks;
}

const Y_FIELD: keyof MonthlyDataPoint = "stock_excess_return";
const W = 400, H = 320;
const PAD = { top: 32, right: 32, bottom: 60, left: 76 };
const IW = W - PAD.left - PAD.right;
const IH = H - PAD.top - PAD.bottom;

function ols(pts: { x: number; y: number }[]) {
  if (pts.length < 3) return null;
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const sxy = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0);
  const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  const syy = pts.reduce((s, p) => s + (p.y - my) ** 2, 0);
  if (sxx === 0) return null;
  const beta = sxy / sxx;
  return { beta, alpha: my - beta * mx, r2: syy === 0 ? 0 : sxy ** 2 / (sxx * syy) };
}

function sc(v: number, lo: number, hi: number, a: number, b: number) {
  return hi === lo ? (a + b) / 2 : a + ((v - lo) / (hi - lo)) * (b - a);
}

export default function ScatterPlot({ data, mode }: { data: MonthlyDataPoint[]; mode: ScatterMode }) {
  const { xField, xLabel, xFmt } = MODE_CONFIG[mode];

  const pts = useMemo(
    () => data
      .filter((d) => d[xField] != null && d[Y_FIELD] != null)
      .map((d) => ({ x: d[xField] as number, y: d[Y_FIELD] as number, regime: d.regime })),
    [data, xField]
  );

  const fit = useMemo(() => ols(pts), [pts]);

  const { xLo, xHi, yLo, yHi } = useMemo(() => {
    if (!pts.length) return { xLo: -1, xHi: 1, yLo: -1, yHi: 1 };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const xR = (Math.max(...xs) - Math.min(...xs)) || 1;
    const yR = (Math.max(...ys) - Math.min(...ys)) || 1;
    return {
      xLo: Math.min(...xs) - xR * 0.12,
      xHi: Math.max(...xs) + xR * 0.12,
      yLo: Math.min(...ys) - yR * 0.12,
      yHi: Math.max(...ys) + yR * 0.12,
    };
  }, [pts]);

  const toSvg = (x: number, y: number) => ({
    cx: PAD.left + sc(x, xLo, xHi, 0, IW),
    cy: PAD.top  + sc(y, yHi, yLo, 0, IH),
  });

  const regLine = useMemo(() => {
    if (!fit) return null;
    return {
      x1: PAD.left,           y1: PAD.top + sc(fit.alpha + fit.beta * xLo, yHi, yLo, 0, IH),
      x2: PAD.left + IW,      y2: PAD.top + sc(fit.alpha + fit.beta * xHi, yHi, yLo, 0, IH),
    };
  }, [fit, xLo, xHi, yHi, yLo]);

  if (pts.length < 5) {
    return (
      <div className="flex items-center justify-center py-10 text-xs text-ink-muted">
        Select more periods to see scatter
      </div>
    );
  }

  const xTicks = useMemo(() => niceTicks(xLo, xHi, 5), [xLo, xHi]);
  const yTicks = useMemo(() => niceTicks(yLo, yHi, 5), [yLo, yHi]);

  return (
    <div className="flex flex-col gap-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full rounded-scatter bg-card block">
        {/* Horizontal gridlines + Y tick labels */}
        {yTicks.map((v, i) => {
          const sy = PAD.top + sc(v, yHi, yLo, 0, IH);
          return (
            <g key={i}>
              <line x1={PAD.left} x2={PAD.left + IW} y1={sy} y2={sy} stroke="oklch(90% 0.006 250)" strokeWidth={1} />
              <line x1={PAD.left - 4} x2={PAD.left} y1={sy} y2={sy} stroke="oklch(70% 0.01 250)" strokeWidth={1} />
              <text x={PAD.left - 7} y={sy} textAnchor="end" dominantBaseline="middle" fontSize={10} fill="oklch(52% 0.01 250)">
                {Y_FMT(v)}
              </text>
            </g>
          );
        })}
        {/* X tick marks + labels */}
        {xTicks.map((v, i) => {
          const sx = PAD.left + sc(v, xLo, xHi, 0, IW);
          return (
            <g key={i}>
              <line x1={sx} x2={sx} y1={PAD.top + IH} y2={PAD.top + IH + 4} stroke="oklch(70% 0.01 250)" strokeWidth={1} />
              <text x={sx} y={PAD.top + IH + 14} textAnchor="middle" fontSize={10} fill="oklch(52% 0.01 250)">
                {xFmt(v)}
              </text>
            </g>
          );
        })}
        {/* Axis lines */}
        <line x1={PAD.left} y1={PAD.top} x2={PAD.left} y2={PAD.top + IH} stroke="oklch(70% 0.01 250)" strokeWidth={1} />
        <line x1={PAD.left} y1={PAD.top + IH} x2={PAD.left + IW} y2={PAD.top + IH} stroke="oklch(70% 0.01 250)" strokeWidth={1} />
        {regLine && (
          <line x1={regLine.x1} y1={regLine.y1} x2={regLine.x2} y2={regLine.y2} stroke="oklch(25% 0.01 250)" strokeWidth={1.6} />
        )}
        {pts.map((p, i) => {
          const { cx, cy } = toSvg(p.x, p.y);
          return (
            <circle key={i} cx={cx} cy={cy} r={4} fill={REGIME_COLORS[p.regime] ?? "oklch(75% 0.01 250)"} fillOpacity={0.8} />
          );
        })}
        {/* X-axis label */}
        <text x={PAD.left + IW / 2} y={PAD.top + IH + 36} textAnchor="middle" fontSize={13} fill="oklch(45% 0.01 250)">
          {xLabel}
        </text>
        {/* Y-axis label */}
        <text
          x={PAD.left - 54}
          y={PAD.top + IH / 2}
          textAnchor="middle"
          fontSize={13}
          fill="oklch(45% 0.01 250)"
          transform={`rotate(-90, ${PAD.left - 48}, ${PAD.top + IH / 2})`}
        >
          Stock excess return
        </text>
      </svg>
      <p className="text-center font-mono text-sm text-ink-mid">
        {fit ? `slope β = ${fit.beta.toFixed(3)}  ·  R² = ${fit.r2.toFixed(3)}` : "no months selected"}
      </p>
    </div>
  );
}
