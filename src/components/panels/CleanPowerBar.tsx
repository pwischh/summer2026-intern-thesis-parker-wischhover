"use client";

const STATUS_COLORS: Record<string, string> = {
  operating:          "oklch(58% 0.13 150)",
  construction:       "oklch(70% 0.1 150)",
  "pre-construction": "oklch(80% 0.06 150)",
  announced:          "oklch(85% 0.02 250)",
  shelved:            "oklch(70% 0.01 60)",
  cancelled:          "oklch(55% 0.01 60)",
  retired:            "oklch(80% 0.01 250)",
  mothballed:         "oklch(75% 0.01 250)",
};

const ORDER = ["operating", "construction", "pre-construction", "announced", "shelved", "cancelled", "retired", "mothballed"];

interface Props {
  breakdown: Record<string, number>;
  totalMw: number;
}

export default function CleanPowerBar({ breakdown, totalMw }: Props) {
  if (totalMw <= 0) {
    return <p className="text-xs text-ink-muted m-0">No mapped clean power capacity</p>;
  }

  const segments = ORDER
    .map((s) => ({ status: s, mw: breakdown[s] ?? 0 }))
    .filter((s) => s.mw > 0);

  return (
    <div className="flex flex-col gap-2">
      <p className="text-base font-semibold text-ink m-0">Clean power maturity — MW by status</p>
      {/* Segmented bar */}
      <div className="flex h-[22px] rounded-sm overflow-hidden">
        {segments.map(({ status, mw }) => (
          <div
            key={status}
            title={`${status}: ${mw.toFixed(0)} MW`}
            style={{
              width: `${(mw / totalMw) * 100}%`,
              background: STATUS_COLORS[status] ?? "oklch(80% 0.01 250)",
              minWidth: 2,
            }}
          />
        ))}
      </div>
      {/* Legend */}
      <div className="flex flex-wrap gap-x-3 gap-y-1">
        {segments.map(({ status, mw }) => (
          <span key={status} className="flex items-center gap-1 text-[11px] text-ink-mid">
            <span
              className="w-[7px] h-[7px] rounded-[1px] shrink-0"
              style={{ background: STATUS_COLORS[status] ?? "oklch(80% 0.01 250)" }}
            />
            {status} ({((mw / totalMw) * 100).toFixed(0)}%)
          </span>
        ))}
      </div>
    </div>
  );
}
