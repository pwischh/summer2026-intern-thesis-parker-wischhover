"use client";

import { useState, useMemo } from "react";
import type { MonthlyDataPoint } from "@/lib/types/Stats";
import ScatterPlot, { type ScatterMode } from "./ScatterPlot";

const REGIMES = [
  "Pre-COVID",
  "COVID crash & recovery",
  "Energy spike",
  "Russia/Ukraine & IRA",
  "Post-IRA normalization",
] as const;

const REGIME_COLORS: Record<string, string> = {
  "Pre-COVID":                    "oklch(60% 0.01 250)",
  "COVID crash & recovery":       "oklch(58% 0.19 25)",
  "Energy spike":                 "oklch(65% 0.17 60)",
  "Russia/Ukraine & IRA":         "oklch(55% 0.15 300)",
  "Post-IRA normalization":       "oklch(55% 0.13 170)",
};

const TABS: { id: ScatterMode; label: string; description: string }[] = [
  { id: "commodity", label: "Oil Price",      description: "How monthly stock returns move with Brent crude price changes." },
  { id: "market",    label: "Market Return",  description: "How monthly stock returns move with the broader market (S&P 500)." },
  { id: "rate",      label: "Rate Move",      description: "How monthly stock returns move with 10-year Treasury yield." },
];

function SegControl<T extends string>({
  options, value, onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div className="flex bg-[oklch(95%_0.006_250)] rounded p-[3px] gap-0.5">
      {options.map((opt) => (
        <button
          key={opt.id}
          onClick={() => onChange(opt.id)}
          className={[
            "flex-1 py-[5px] px-2 text-sm font-medium border-none rounded-sm cursor-pointer transition-all whitespace-nowrap",
            value === opt.id
              ? "bg-white text-ink shadow-active-tab"
              : "bg-transparent text-ink-muted",
          ].join(" ")}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

export default function SensitivityTab({
  monthlySeries,
  loading = false,
}: {
  monthlySeries: MonthlyDataPoint[];
  loading?: boolean;
}) {
  const [mode, setMode] = useState<ScatterMode>("commodity");
  const [activeRegimes, setActiveRegimes] = useState<Set<string>>(new Set(REGIMES));
  const [hoveredRegime, setHoveredRegime] = useState<string | null>(null);

  // Derive year ranges per regime from the data
  const regimeYears = useMemo(() => {
    const map: Record<string, { min: number; max: number }> = {};
    for (const d of monthlySeries) {
      const y = new Date(d.date).getFullYear();
      if (!map[d.regime]) map[d.regime] = { min: y, max: y };
      else { map[d.regime].min = Math.min(map[d.regime].min, y); map[d.regime].max = Math.max(map[d.regime].max, y); }
    }
    return map;
  }, [monthlySeries]);

  const toggleRegime = (regime: string) => {
    setActiveRegimes((prev) => {
      const next = new Set(prev);
      if (next.has(regime)) {
        if (next.size > 1) next.delete(regime);
      } else {
        next.add(regime);
      }
      return next;
    });
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <div
          className="w-5 h-5 rounded-full border-2 border-rim animate-spin"
          style={{ borderTopColor: "oklch(35% 0.01 250)" }}
        />
      </div>
    );
  }

  if (monthlySeries.length === 0) {
    return (
      <div className="flex flex-col items-center gap-2 py-8 text-center">
        <div className="w-9 h-9 rounded-full bg-[oklch(94%_0.006_250)] flex items-center justify-center text-lg text-ink-muted">
          —
        </div>
        <p className="text-md font-semibold text-ink m-0">No sensitivity data available</p>
        <p className="text-sm text-ink-muted m-0 max-w-[260px]">
          No financial time series is available for this company.
        </p>
      </div>
    );
  }

  const filtered = monthlySeries.filter((d) => activeRegimes.has(d.regime));

  return (
    <div className="flex flex-col gap-3.5">
      <SegControl options={TABS} value={mode} onChange={setMode} />
      <p className="text-[12px] text-ink-muted m-0 -mt-1">
        {TABS.find((t) => t.id === mode)!.description}
      </p>

      {/* Regime toggles */}
      <div className="flex flex-col gap-[3px]">
        {REGIMES.map((regime) => {
          const active = activeRegimes.has(regime);
          const color = REGIME_COLORS[regime];
          const yr = regimeYears[regime];
          const span = yr ? (yr.min === yr.max ? `${yr.min}` : `${yr.min}–${yr.max}`) : "";
          return (
            <button
              key={regime}
              onClick={() => toggleRegime(regime)}
              className="flex items-center gap-2.5 w-full text-left rounded px-2 py-[5px] border-none cursor-pointer transition-colors"
              onMouseEnter={() => setHoveredRegime(regime)}
              onMouseLeave={() => setHoveredRegime(null)}
              style={{
                background: active
                  ? `oklch(from ${color} l c h / ${hoveredRegime === regime ? 0.14 : 0.08})`
                  : hoveredRegime === regime ? "oklch(93% 0.006 250)" : undefined,
              }}
            >
              <span
                className="w-[3px] self-stretch rounded-full shrink-0 transition-opacity"
                style={{ background: color, opacity: active ? 1 : 0.25 }}
              />
              <span className={`text-[12px] font-medium flex-1 transition-colors ${active ? "text-ink" : "text-ink-muted"}`}>
                {regime}
              </span>
              <span className={`text-[11px] font-mono text-ink shrink-0 ${active ? "text-ink" : "text-ink-muted"}`}>{span}</span>
            </button>
          );
        })}
      </div>

      <ScatterPlot data={filtered} mode={mode} />
    </div>
  );
}
