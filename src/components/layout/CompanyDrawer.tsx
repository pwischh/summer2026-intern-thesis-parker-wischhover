"use client";

import { useState, useEffect } from "react";
import type { CompanyStats, MonthlyDataPoint } from "@/lib/types/Stats";
import MetricsTab from "@/components/panels/MetricsTab";
import SensitivityTab from "@/components/panels/SensitivityTab";

type DrawerTab = "metrics" | "sensitivity";

// Sensitivity series are fetched once per company per page session.
const sensitivityCache = new Map<string, MonthlyDataPoint[]>();

interface Props {
  company: { canonical_name: string; ticker: string | null; slug: string };
  onClose: () => void;
  onCompare: () => void;
}

function SegControl({ value, onChange }: { value: DrawerTab; onChange: (t: DrawerTab) => void }) {
  const tabs: { id: DrawerTab; label: string }[] = [
    { id: "metrics",     label: "Metrics" },
    { id: "sensitivity", label: "Sensitivity" },
  ];
  return (
    <div className="flex bg-[oklch(95%_0.006_250)] rounded p-[3px] gap-0.5">
      {tabs.map((t) => (
        <button
          key={t.id}
          onClick={() => onChange(t.id)}
          className={[
            "flex-1 py-[5px] text-base font-medium border-none rounded-sm cursor-pointer transition-all",
            value === t.id
              ? "bg-white text-ink shadow-active-tab"
              : "bg-transparent text-ink-muted",
          ].join(" ")}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

export default function CompanyDrawer({ company, onClose, onCompare }: Props) {
  const [tab, setTab]   = useState<DrawerTab>("metrics");
  const [stats, setStats] = useState<CompanyStats | null>(null);
  const [loading, setLoading] = useState(false);
  const [sensitivity, setSensitivity] = useState<MonthlyDataPoint[] | null>(null);
  const [sensitivityLoading, setSensitivityLoading] = useState(false);

  useEffect(() => {
    setTab("metrics");
    setStats(null);
    setSensitivity(sensitivityCache.get(company.slug) ?? null);
    setLoading(true);
    fetch(`/api/stats/${company.slug}`)
      .then((r) => r.json())
      .then(setStats)
      .catch(() => setStats(null))
      .finally(() => setLoading(false));
  }, [company.slug]);

  const handleTabChange = (t: DrawerTab) => {
    setTab(t);
    if (t !== "sensitivity" || sensitivity !== null) return;
    const cached = sensitivityCache.get(company.slug);
    if (cached) {
      setSensitivity(cached);
      return;
    }
    setSensitivityLoading(true);
    fetch(`/api/stats/${company.slug}/sensitivity`)
      .then((r) => r.json())
      .then((d) => {
        const series: MonthlyDataPoint[] = d.monthly_series ?? [];
        sensitivityCache.set(company.slug, series);
        setSensitivity(series);
      })
      .catch(() => setSensitivity([]))
      .finally(() => setSensitivityLoading(false));
  };

  return (
    <div className="absolute top-0 right-0 bottom-0 w-[400px] max-w-[92vw] bg-white border-l border-rim shadow-drawer flex flex-col z-30 animate-[drawerIn_0.18s_ease]">
      {/* Sticky header */}
      <div className="px-5 pt-[18px] pb-3.5 border-b border-rim-faint flex flex-col gap-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="text-2xl font-bold tracking-[-0.01em] text-ink truncate">
              {company.canonical_name}
            </span>
            {company.ticker && (
              <span className="text-base font-normal font-mono text-ink-muted shrink-0">
                {company.ticker}
              </span>
            )}
          </div>
          <div className="flex gap-1.5 shrink-0">
            <button
              onClick={onCompare}
              className="inline-flex items-center px-[13px] py-[5px] rounded text-sm font-bold text-white border-none cursor-pointer"
              style={{
                background: "linear-gradient(100deg, oklch(58% 0.16 45), oklch(56% 0.15 320), oklch(56% 0.14 260))",
              }}
            >
              <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" className="mr-1 -mb-px">
                <path d="M9.01 14H2v2h7.01v3L13 15l-3.99-4v3zm5.98-1v-3H22V8h-7.01V5L11 9l3.99 4z"/>
              </svg>
              Compare
            </button>
            <button
              onClick={onClose}
              aria-label="Close"
              className="w-7 h-7 rounded bg-[oklch(94%_0.006_250)] border-none cursor-pointer flex items-center justify-center text-sm text-ink-mid hover:bg-[oklch(90%_0.006_250)]"
            >
              <svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true">
                <path d="M3 3L9 9M9 3L3 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round"/>
              </svg>
            </button>
          </div>
        </div>
        <SegControl value={tab} onChange={handleTabChange} />
      </div>

      {/* Scrollable body */}
      <div className="flex-1 overflow-y-auto px-5 pt-4 pb-6">
        {loading ? (
          <p className="text-md text-ink-muted">Loading…</p>
        ) : !stats ? (
          <p className="text-md text-ink-muted">No data available.</p>
        ) : tab === "metrics" ? (
          <MetricsTab stats={stats} company={company.slug} />
        ) : (
          <SensitivityTab
            monthlySeries={sensitivity ?? []}
            loading={sensitivityLoading}
          />
        )}
      </div>
    </div>
  );
}
