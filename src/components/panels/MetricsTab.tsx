"use client";

import { useEffect, useRef, useState } from "react";
import type { CompanyStats } from "@/lib/types/Stats";
import CleanPowerBar from "./CleanPowerBar";

const METRIC_INFO: Record<string, string> = {
  "Reserve life":      "Years left of reserves at current production rate. Higher = more durable production base.",
  "Non-OECD reserves": "Share of reserves in faster-growing non-OECD markets. Higher = better demand alignment.",
  "Clean maturity":    "Operating clean power as % of total mapped capacity. Higher = more diverse power portfolio.",
  "Clean capacity":    "Total mapped clean power, across all project statuses.",
  "Sharpe ratio":      "Annualized excess return ÷ volatility, 2015–2025. Higher = better risk-adjusted return.",
  "Brent Beta":           "Monthly stock return sensitivity to standard oil (Brent) price changes. Higher = more commodity-exposed.",
};

function MetricCard({ label, value, flipTooltip }: { label: string; value: string; sub?: string; flipTooltip?: boolean }) {
  const [showInfo, setShowInfo] = useState(false);
  const info = METRIC_INFO[label];

  return (
    <div className="bg-card rounded-card p-[11px_12px] relative">
      <div className="flex items-start justify-between gap-1">
        <p className="text-[11px] uppercase tracking-[0.03em] text-ink-muted m-0">{label}</p>
        {info && (
          <div
            className="relative shrink-0"
            onMouseEnter={() => setShowInfo(true)}
            onMouseLeave={() => setShowInfo(false)}
          >
            <button className="w-[15px] h-[15px] rounded-full bg-rim border-none cursor-default text-[10px] font-bold font-mono text-ink-mid flex items-center justify-center">
              i
            </button>
            {showInfo && (
              <div className={`absolute top-5 w-[190px] bg-[oklch(20%_0.01_250/0.96)] text-white text-[11px] p-[8px_10px] rounded shadow-tooltip z-50 leading-snug ${flipTooltip ? "left-0" : "right-0"}`}>
                {info}
              </div>
            )}
          </div>
        )}
      </div>
      <p className="text-3xl font-bold font-mono text-ink mt-1 mb-0">{value}</p>
    </div>
  );
}

// Persists across drawer open/close for the browser session
const summaryCache = new Map<string, string>();

export default function MetricsTab({ stats, company }: { stats: CompanyStats; company: string }) {
  const [summary, setSummary] = useState(() => summaryCache.get(company) ?? "");
  const [loading, setLoading] = useState(false);
  const fetching = useRef<string | null>(null);

  useEffect(() => {
    if (summaryCache.has(company) || fetching.current === company) return;
    fetching.current = company;
    setSummary("");
    setLoading(true);

    fetch("/api/ai/summary", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ company }),
    })
      .then(async (res) => {
        if (!res.body) return;
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        let text = "";
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          text += dec.decode(value, { stream: true });
          setSummary(text);
        }
        summaryCache.set(company, text);
      })
      .catch(() => setSummary("Unable to generate summary."))
      .finally(() => setLoading(false));
  }, [company]);

  const rl = stats.reserve_life;
  const cm = stats.clean_maturity;

  return (
    <div className="flex flex-col gap-3.5">
      {/* AI summary callout */}
      <div className="bg-ai-bg border border-ai-rim rounded-card p-[10px_12px]">
        <p className="text-2xs font-bold uppercase tracking-[0.05em] text-ai-ink mb-1.5 mt-0">
          AI Summary
        </p>
        {loading && !summary ? (
          <p className="text-sm text-ink-muted italic m-0">Generating…</p>
        ) : (
          <p className="text-sm leading-[1.45] text-ink m-0">{summary || "—"}</p>
        )}
      </div>

      {/* 2-column metric grid */}
      <div className="grid grid-cols-2 gap-[9px]">
        <MetricCard flipTooltip
          label="Reserve life"
          value={rl?.reserve_life_years != null ? `${rl.reserve_life_years.toFixed(1)} yrs` : "—"}
        />
        <MetricCard
          label="Non-OECD reserves"
          value={rl?.non_oecd_reserves_pct != null ? `${(rl.non_oecd_reserves_pct * 100).toFixed(0)}%` : "—"}
        />
        <MetricCard flipTooltip
          label="Clean maturity"
          value={cm?.maturity_ratio != null ? `${(cm.maturity_ratio * 100).toFixed(1)}%` : "0%"}
        />
        <MetricCard
          label="Clean capacity"
          value={cm?.total_mapped_mw != null && cm.total_mapped_mw > 0
            ? `${cm.total_mapped_mw.toFixed(0)} MW`
            : "0 MW"}
        />
        <MetricCard flipTooltip
          label="Sharpe ratio"
          value={stats.sharpe_ratio != null ? stats.sharpe_ratio.toFixed(2) : "—"}
        />
        <MetricCard
          label="Brent Beta"
          value={stats.brent_sensitivity?.beta != null ? stats.brent_sensitivity.beta.toFixed(3) : "—"}
        />
      </div>

      {/* Clean power status bar */}
      {cm && (
        <CleanPowerBar
          breakdown={cm.status_breakdown as Record<string, number>}
          totalMw={cm.total_mapped_mw ?? 0}
        />
      )}
    </div>
  );
}
