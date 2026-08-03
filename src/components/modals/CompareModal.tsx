"use client";

import { useState, useEffect } from "react";
import type { Company } from "@/lib/types/Company";

const METRICS: { key: string; label: string; format: (v: number) => string; domain: number; isPct?: boolean }[] = [
  { key: "reserve_life_years",       label: "Reserve life (yrs)",   format: (v) => `${v.toFixed(1)}`, domain: 80 },
  { key: "non_oecd_reserves_pct",    label: "Non-OECD reserves",    format: (v) => `${(v * 100).toFixed(0)}%`, domain: 1, isPct: true },
  { key: "maturity_ratio",           label: "Clean maturity",       format: (v) => `${(v * 100).toFixed(1)}%`, domain: 1, isPct: true },
  { key: "total_mapped_mw",          label: "Clean capacity (MW)",  format: (v) => `${v.toFixed(0)}`,      domain: 100000 },
  { key: "sharpe_ratio",             label: "Sharpe ratio",         format: (v) => v.toFixed(2),            domain: 1 },
  { key: "brent_beta",               label: "Brent β",              format: (v) => v.toFixed(3),            domain: 0.5 },
];

interface StatsSnapshot {
  reserve_life_years: number | null;
  non_oecd_reserves_pct: number | null;
  maturity_ratio: number | null;
  total_mapped_mw: number | null;
  sharpe_ratio: number | null;
  brent_beta: number | null;
}

interface Verdict {
  winner: string;
  thesis: string;
  reasons: { label: string; text: string }[];
}

async function fetchStats(slug: string): Promise<StatsSnapshot> {
  const r = await fetch(`/api/stats/${slug}`);
  const d = await r.json();
  return {
    reserve_life_years:    d.reserve_life?.reserve_life_years ?? null,
    non_oecd_reserves_pct: d.reserve_life?.non_oecd_reserves_pct ?? null,
    maturity_ratio:        d.clean_maturity?.maturity_ratio ?? null,
    total_mapped_mw:       d.clean_maturity?.total_mapped_mw ?? null,
    sharpe_ratio:          d.sharpe_ratio ?? null,
    brent_beta:            d.brent_sensitivity?.beta ?? null,
  };
}

const SIDE_A_COLOR = "oklch(56% 0.11 250)";
const SIDE_B_COLOR = "oklch(58% 0.16 45)";

function MetricBar({ valueA, valueB, domain, label, formatFn, isPct }: {
  valueA: number | null; valueB: number | null;
  domain: number; label: string;
  formatFn: (v: number) => string;
  isPct?: boolean;
}) {
  const norm = (v: number | null) => v == null ? 0 : Math.min(Math.abs(v) / domain * 50, 50);
  const wA = norm(valueA), wB = norm(valueB);

  return (
    <div className="flex flex-col gap-0.5">
      <div className="flex items-center gap-2">
        {/* A value */}
        <span className="w-14 text-right text-md font-semibold font-mono" style={{ color: SIDE_A_COLOR }}>
          {valueA != null ? formatFn(isPct ? valueA : valueA) : "—"}
        </span>
        {/* Track */}
        <div className="flex-1 flex items-center relative h-2 bg-rim rounded-full overflow-hidden">
          <div
            className="absolute right-1/2 top-0 h-full rounded-l"
            style={{ width: `${wA}%`, background: SIDE_A_COLOR }}
          />
          <div
            className="absolute left-1/2 top-0 h-full rounded-r"
            style={{ width: `${wB}%`, background: SIDE_B_COLOR }}
          />
          {/* Center tick */}
          <div className="absolute left-1/2 -translate-x-1/2 w-[1px] h-3.5 bg-[oklch(85%_0.006_250)]" />
        </div>
        {/* B value */}
        <span className="w-14 text-left text-md font-semibold font-mono" style={{ color: SIDE_B_COLOR }}>
          {valueB != null ? formatFn(isPct ? valueB : valueB) : "—"}
        </span>
      </div>
      <p className="text-center text-[11px] text-ink-muted m-0">{label}</p>
    </div>
  );
}

interface Props {
  companies: Company[];
  initialA?: string | null;
  onClose: () => void;
}

export default function CompareModal({ companies, initialA, onClose }: Props) {
  const [compA, setCompA] = useState<string | null>(initialA ?? null);
  const [compB, setCompB] = useState<string | null>(null);
  const [statsA, setStatsA] = useState<StatsSnapshot | null>(null);
  const [statsB, setStatsB] = useState<StatsSnapshot | null>(null);
  const [verdict, setVerdict] = useState<Verdict | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (initialA) fetchStats(initialA).then(setStatsA);
  }, [initialA]);

  const selectA = async (slug: string) => {
    setCompA(slug); setVerdict(null); setError(null);
    const s = await fetchStats(slug);
    setStatsA(s);
  };
  const selectB = async (slug: string) => {
    setCompB(slug); setVerdict(null); setError(null);
    const s = await fetchStats(slug);
    setStatsB(s);
  };

  const canAnalyze = compA && compB && compA !== compB;

  const analyze = async () => {
    if (!canAnalyze) return;
    setLoading(true); setVerdict(null); setError(null);
    try {
      const r = await fetch("/api/ai/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ a: compA, b: compB }),
      });
      if (!r.ok) throw new Error("API error");
      const data = await r.json();
      setVerdict(data);
    } catch {
      setError("Failed to generate comparison. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const nameOf = (slug: string | null) =>
    companies.find((c) => c.slug === slug)?.canonical_name ?? slug ?? "—";

  const winnerColor = verdict?.winner === nameOf(compA) ? SIDE_A_COLOR : SIDE_B_COLOR;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "oklch(20% 0.01 250 / 0.42)" }}
      onClick={onClose}
    >
      <div
        className="bg-white rounded-modal w-[600px] max-w-[95vw] max-h-[90vh] overflow-y-auto"
        style={{ boxShadow: "0 24px 64px oklch(20% 0.01 250 / 0.3)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal header */}
        <div className="flex items-center justify-between px-[22px] pt-[18px] pb-3 border-b border-rim-faint">
          <h2 className="text-xl font-bold text-ink m-0">Investability comparison</h2>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded bg-[oklch(94%_0.006_250)] border-none cursor-pointer flex items-center justify-center text-sm text-ink-mid hover:bg-[oklch(90%_0.006_250)] transition-colors"
          >
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M3 3L9 9M9 3L3 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
            </svg>
          </button>
        </div>

        {/* Body */}
        <div className="px-[22px] pt-[18px] pb-[22px] flex flex-col gap-[15px]">
          {/* Company pickers */}
          <div className="grid grid-cols-2 gap-3">
            {[{ side: "A", color: SIDE_A_COLOR, selected: compA, other: compB, onSelect: selectA },
              { side: "B", color: SIDE_B_COLOR, selected: compB, other: compA, onSelect: selectB }].map(({ side, color, selected, other, onSelect }) => (
              <div key={side}>
                <p className="text-[11px] font-semibold uppercase tracking-[0.04em] mb-1.5 mt-0" style={{ color }}>
                  Company {side}
                </p>
                <div className="relative">
                  <select
                    value={selected ?? ""}
                    onChange={(e) => e.target.value && onSelect(e.target.value)}
                    className="w-full text-md rounded-sm pl-3 pr-8 py-[7px] border cursor-pointer font-medium bg-card text-ink appearance-none"
                    style={{
                      borderColor: selected ? color : undefined,
                      borderWidth: selected ? "1.5px" : undefined,
                    }}
                  >
                    <option value="" disabled>Select a company…</option>
                    {companies.map((c) => (
                      <option key={c.slug} value={c.slug} disabled={c.slug === other}>
                        {c.canonical_name}
                      </option>
                    ))}
                  </select>
                  <svg
                    viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"
                    className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted"
                  >
                    <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/>
                  </svg>
                </div>
              </div>
            ))}
          </div>

          {!compA || !compB ? (
            <p className="text-xs text-ink-muted text-center m-0">Pick a company on each side to compare.</p>
          ) : null}

          {/* Metric bars (show once both sides picked) */}
          {statsA && statsB && !loading && !verdict && (
            <div className="bg-card rounded-[12px] px-[14px] py-3 flex flex-col gap-3">
              {METRICS.map((m) => (
                <MetricBar
                  key={m.key}
                  label={m.label}
                  valueA={(statsA as unknown as Record<string, number | null>)[m.key]}
                  valueB={(statsB as unknown as Record<string, number | null>)[m.key]}
                  domain={m.domain}
                  formatFn={m.format}
                  isPct={m.isPct}
                />
              ))}
            </div>
          )}

          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center gap-3 py-4">
              <div
                className="w-[22px] h-[22px] rounded-full border-[2.5px] border-rim animate-spin"
                style={{ borderTopColor: "oklch(35% 0.01 250)" }}
              />
              <span className="text-xs text-ink-muted">Analyzing {nameOf(compA)} vs {nameOf(compB)}…</span>
            </div>
          )}

          {/* Error */}
          {error && <p className="text-xs text-danger text-center m-0">{error}</p>}

          {/* Verdict */}
          {verdict && (
            <div
              className="rounded-[12px] p-[16px_18px] border"
              style={{ borderColor: winnerColor, background: winnerColor.replace(")", " / 0.07)") }}
            >
              <p className="text-[10.5px] uppercase tracking-[0.04em] text-ink-mid m-0 mb-1">Verdict</p>
              <div className="flex items-baseline gap-2 mb-2">
                <span className="text-xl font-bold" style={{ color: winnerColor }}>
                  {verdict.winner}
                </span>
              </div>
              <p className="text-md text-ink mb-3 mt-0">{verdict.thesis}</p>
              <div className="flex flex-col gap-2">
                {verdict.reasons.map((r, i) => (
                  <div key={i} className="bg-white rounded-card px-3 py-2">
                    <p className="text-[10px] font-bold uppercase tracking-[0.04em] m-0 mb-0.5" style={{ color: winnerColor }}>
                      {r.label}
                    </p>
                    <p className="text-xs text-ink m-0">{r.text}</p>
                  </div>
                ))}
              </div>
              <button
                onClick={() => { setVerdict(null); }}
                className="mt-3 px-4 py-2 rounded-pill text-sm font-semibold border border-rim bg-white text-ink cursor-pointer w-full"
              >
                ↺ Compare again
              </button>
            </div>
          )}

          {/* Analyze button */}
          {!loading && !verdict && (
            <button
              onClick={analyze}
              disabled={!canAnalyze}
              className={[
                "w-full rounded-[10px] py-[10px] text-md font-semibold border-none cursor-pointer transition-colors",
                canAnalyze
                  ? "bg-ink text-white"
                  : "bg-[oklch(92%_0.006_250)] text-ink-muted cursor-not-allowed",
              ].join(" ")}
            >
              {canAnalyze ? "Analyze" : "Pick two different companies"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
