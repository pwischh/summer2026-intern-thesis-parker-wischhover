"use client";

import type { Asset } from "@/lib/types/Asset";

const TYPE_LABELS: Record<string, string> = {
  oil: "Oil", gas: "Gas", solar: "Solar", wind: "Wind",
  coal: "Coal", other_clean: "Clean energy",
};

const TYPE_COLORS: Record<string, string> = {
  oil:         "oklch(58% 0.16 45)",
  gas:         "oklch(56% 0.11 250)",
  solar:       "oklch(58% 0.13 150)",
  wind:        "oklch(58% 0.13 150)",
  other_clean: "oklch(58% 0.13 150)",
  coal:        "oklch(38% 0.02 60)",
};

const NULL_COLOR = "oklch(65% 0.01 250)";

function statusInfo(status: string): { label: string; color: string } {
  const devStatuses = ["construction","pre-construction","announced","discovered","in-development","exploration"];
  if (status === "operating") return { label: "Operating",            color: "oklch(52% 0.14 150)" };
  if (devStatuses.includes(status)) return { label: formatStatus(status), color: "oklch(58% 0.13 80)"  };
  return { label: formatStatus(status), color: "oklch(55% 0.01 250)" };
}

function formatStatus(s: string) {
  return s.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
}

function withAlpha(oklch: string, a: number) {
  return oklch.replace(")", ` / ${a})`);
}

interface Props {
  asset: Asset;
  onClose: () => void;
}

export default function AssetCard({ asset, onClose }: Props) {
  const typeColor  = TYPE_COLORS[asset.energy_type] ?? NULL_COLOR;
  const typeLabel  = TYPE_LABELS[asset.energy_type] ?? asset.energy_type;
  const { label: statusLabel, color: statusColor } = statusInfo(asset.status);

  const oecdLabel = asset.is_oecd == null ? "OECD unknown" : asset.is_oecd ? "OECD" : "Non-OECD";
  const oecdColor = asset.is_oecd == null ? NULL_COLOR
    : asset.is_oecd ? "oklch(50% 0.13 250)" : "oklch(55% 0.15 45)";

  const currentYear = 2026;
  const yearsActive = asset.start_year != null && asset.status === "operating"
    ? currentYear - asset.start_year : null;

  const isField = asset.source === "GOGET";

  return (
    <div
      className="absolute bottom-4 left-4 z-20 bg-white w-[310px] rounded-card"
      style={{
        border: "1px solid oklch(88% 0.006 250)",
        boxShadow: "0 8px 28px oklch(20% 0.01 250 / 0.14)",
      }}
    >
      {/* Name + close on same row */}
      <div className="flex items-start justify-between gap-2 px-4 pt-3.5 pb-2.5">
        <p className="text-[16px] font-bold text-ink m-0 leading-snug flex-1">
          {asset.name ?? "Unnamed facility"}
        </p>
        <button
          onClick={onClose}
          className="w-6 h-6 rounded flex items-center justify-center bg-[oklch(94%_0.006_250)] border-none cursor-pointer text-ink-mid hover:bg-[oklch(90%_0.006_250)] shrink-0 mt-0.5"
        >
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
            <path d="M2 2L8 8M8 2L2 8" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round"/>
          </svg>
        </button>
      </div>

      {/* Chip row: status · type · oecd */}
      <div className="px-4 pb-3 flex flex-wrap gap-1.5">
        <Chip label={statusLabel} color={statusColor} dot />
        <Chip label={typeLabel}   color={typeColor} />
        <Chip label={oecdLabel}   color={oecdColor} />
      </div>

      {/* Details */}
      <div className="border-t border-rim-faint px-4 pt-3 pb-4 flex flex-col gap-2">
        <Row label="Country"  value={asset.country} />
        {asset.operator && (
          <Row label="Operator" value={asset.operator} />
        )}
        <Row
          label={isField ? "Production" : "Online"}
          value={
            asset.start_year != null
              ? yearsActive != null
                ? `Since ${asset.start_year} (${yearsActive} yrs operating)`
                : `Since ${asset.start_year}`
              : "—"
          }
        />
        {!isField && (
          <Row
            label="Capacity"
            value={asset.capacity_mw != null ? `${asset.capacity_mw.toLocaleString()} MW` : "—"}
          />
        )}
        <Row
          label="Owner(s)"
          value={
            asset.companies.length === 0
              ? "—"
              : asset.equity_stakes
              ? asset.companies
                  .map((co) => {
                    const pct = asset.equity_stakes![co];
                    return pct != null ? `${co} ${Math.round(pct * 100)}%` : co;
                  })
                  .join(" · ")
              : asset.companies.join(" · ")
          }
        />
        <Row label="Dataset" value={isField ? "Global Oil & Gas" : "Global Power"} />
      </div>
    </div>
  );
}

function Chip({ label, color, dot }: { label: string; color: string; dot?: boolean }) {
  return (
    <span
      className="inline-flex items-center gap-1 text-[12px] font-semibold px-2.5 py-[4px] rounded-full"
      style={{ background: withAlpha(color, 0.1), color }}
    >
      {dot && <span className="w-[5px] h-[5px] rounded-full shrink-0" style={{ background: color }} />}
      {label}
    </span>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-[13px]">
      <span className="text-ink-muted w-[72px] shrink-0">{label}</span>
      <span className="text-ink font-medium">{value}</span>
    </div>
  );
}
