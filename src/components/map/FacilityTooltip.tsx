"use client";

import type { Asset } from "@/lib/types/Asset";

interface Props {
  asset: Asset;
  x: number; // event.clientX (viewport px)
  y: number; // event.clientY (viewport px)
}

export default function FacilityTooltip({ asset, x, y }: Props) {
  const W      = 240;
  const OFFSET = 14;

  const flipLeft = x + W + OFFSET > (typeof window !== "undefined" ? window.innerWidth : 9999);
  const left = flipLeft ? x - W - OFFSET : x + OFFSET;
  const top  = Math.max(4, y - 28);

  const owner = asset.companies.length > 0 ? asset.companies.join(", ") : null;

  return (
    <div
      className="fixed z-50 pointer-events-none rounded"
      style={{
        left,
        top,
        width: W,
        background: "oklch(20% 0.01 250 / 0.94)",
        padding: "9px 11px",
        boxShadow: "0 8px 24px oklch(20% 0.01 250 / 0.25)",
      }}
    >
      <p className="text-md font-bold text-white m-0 leading-snug">
        {asset.name ?? "Unnamed facility"}
      </p>
      <p className="text-[13px] text-ink-ghost m-0 mt-[4px] truncate">
        {asset.country}{owner ? ` · ${owner}` : ""}
      </p>
    </div>
  );
}
