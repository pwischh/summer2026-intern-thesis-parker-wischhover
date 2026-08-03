"use client";

import { useState, useRef, useEffect } from "react";
import type { Company } from "@/lib/types/Company";
import type { EnergyType, AssetStatus } from "@/lib/types/Asset";

// Status buckets shown as chips → map to raw status values
const STATUS_GROUPS: Record<string, AssetStatus[]> = {
  "Operating":            ["operating"],
  "In development":       ["construction", "pre-construction", "announced", "discovered", "in-development", "exploration"],
  "Cancelled or retired": ["cancelled", "shelved", "retired", "mothballed", "abandoned", "decommissioning", "shut-in"],
};

// Energy type groups (Clean = 3 underlying types)
const ENERGY_GROUPS: Record<string, EnergyType[]> = {
  Oil:   ["oil"],
  Gas:   ["gas"],
  Clean: ["solar", "wind", "other_clean"],
  Coal:  ["coal"],
};

const ENERGY_COLORS: Record<string, string> = {
  Oil:   "oklch(58% 0.16 45)",
  Gas:   "oklch(56% 0.11 250)",
  Clean: "oklch(58% 0.13 150)",
  Coal:  "oklch(38% 0.02 60)",
};

const OECD_OPTIONS: { label: string; value: "oecd" | "non_oecd"; color: string }[] = [
  { label: "OECD",     value: "oecd",     color: "oklch(55% 0.14 250)" },
  { label: "Non-OECD", value: "non_oecd", color: "oklch(60% 0.16 45)"  },
];

const ALL_ENERGY_TYPES = (Object.values(ENERGY_GROUPS) as EnergyType[][]).flat();
const ALL_STATUS_VALUES = (Object.values(STATUS_GROUPS) as AssetStatus[][]).flat();

interface Props {
  majors: Company[];
  others: Company[];
  selectedCompany: string | null;
  selectedEnergyTypes: EnergyType[];
  selectedStatuses: AssetStatus[];
  oecdFilter: "all" | "oecd" | "non_oecd";
  colorMode: "type" | "oecd";
  onSelectCompany: (slug: string) => void;
  onClearCompany: () => void;
  onEnergyTypesChange: (types: EnergyType[]) => void;
  onStatusesChange: (statuses: AssetStatus[]) => void;
  onOecdFilterChange: (filter: "all" | "oecd" | "non_oecd") => void;
  onColorModeChange: (mode: "type" | "oecd") => void;
  onOpenCompare: () => void;
}

export default function Header({
  majors, others, selectedCompany,
  selectedEnergyTypes, selectedStatuses, oecdFilter, colorMode,
  onSelectCompany, onClearCompany,
  onEnergyTypesChange, onStatusesChange, onOecdFilterChange, onColorModeChange,
  onOpenCompare,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  // Close "More" dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  // empty array = "all" (no filter) — treat as fully active
  const energyGroupActive = (group: string) =>
    selectedEnergyTypes.length === 0 ||
    ENERGY_GROUPS[group].every((t) => selectedEnergyTypes.includes(t));

  const statusGroupActive = (group: string) =>
    selectedStatuses.length === 0 ||
    STATUS_GROUPS[group].every((s) => selectedStatuses.includes(s));

  const toggleEnergyGroup = (group: string) => {
    const types = ENERGY_GROUPS[group];
    if (energyGroupActive(group)) {
      // Deactivate: remove this group from the active set
      const current = selectedEnergyTypes.length === 0 ? ALL_ENERGY_TYPES : selectedEnergyTypes;
      onEnergyTypesChange(current.filter((t) => !types.includes(t)));
    } else {
      // Activate: add this group
      const next = Array.from(new Set([...selectedEnergyTypes, ...types]));
      // If now covers all types, reset to empty (= all)
      onEnergyTypesChange(ALL_ENERGY_TYPES.every((t) => next.includes(t)) ? [] : next);
    }
  };

  const toggleStatusGroup = (group: string) => {
    const statuses = STATUS_GROUPS[group];
    if (statusGroupActive(group)) {
      const current = selectedStatuses.length === 0 ? ALL_STATUS_VALUES : selectedStatuses;
      onStatusesChange(current.filter((s) => !statuses.includes(s)));
    } else {
      const next = Array.from(new Set([...selectedStatuses, ...statuses])) as AssetStatus[];
      onStatusesChange(ALL_STATUS_VALUES.every((s) => next.includes(s)) ? [] : next);
    }
  };

  return (
    <div
      className="absolute top-0 left-0 right-0 z-20 flex flex-col"
      style={{ backdropFilter: "blur(10px)" }}
    >
      {/* Row 1: title + company pills + compare */}
      <div
        className="flex items-center gap-3 px-[18px] py-[10px] border-b border-rim-faint"
        style={{ background: "oklch(99% 0.002 250 / 0.92)" }}
      >
        <span className="text-lg font-bold tracking-[-0.01em] text-ink shrink-0">
          Oil Majors Facility Map
        </span>
        <div className="w-px h-5 bg-rim shrink-0" />

        {/* Major company pills */}
        <div className="flex items-center gap-1.5 flex-wrap flex-1">
          {majors.map((c) => {
            const active = selectedCompany === c.slug;
            const label = c.canonical_name;
            return (
              <button
                key={c.slug}
                onClick={() => onSelectCompany(c.slug)}
                className={[
                  "text-base font-bold whitespace-nowrap rounded-pill px-[13px] py-[6px] border-none cursor-pointer transition-colors",
                  active
                    ? "bg-pill text-white"
                    : "bg-[oklch(94%_0.006_250)] text-ink hover:bg-[oklch(90%_0.006_250)]",
                ].join(" ")}
              >
                {label}
              </button>
            );
          })}

          {/* More dropdown */}
          {others.length > 0 && (() => {
            const selectedOther = others.find((c) => c.slug === selectedCompany) ?? null;
            return (
              <div ref={moreRef} className="relative">
                <button
                  onClick={() => setMoreOpen((o) => !o)}
                  className={[
                    "inline-flex items-center text-base whitespace-nowrap rounded-pill px-[12px] py-[6px] border cursor-pointer transition-colors",
                    selectedOther
                      ? "font-bold bg-pill text-white border-pill"
                      : "border-rim bg-transparent text-ink hover:bg-[oklch(94%_0.006_250)]",
                  ].join(" ")}
                >
                  <span className="truncate max-w-[130px]">
                    {selectedOther ? selectedOther.canonical_name : "More"}
                  </span>
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true" className="ml-0.5 -mb-px shrink-0">
                    <path d="M16.59 8.59L12 13.17 7.41 8.59 6 10l6 6 6-6z"/>
                  </svg>
                </button>
                {moreOpen && (
                  <div
                    className="absolute top-[calc(100%+6px)] left-0 bg-white rounded-card shadow-dropdown z-30 min-w-[160px] py-1"
                    style={{ border: "1px solid oklch(88% 0.006 250)" }}
                  >
                    {others.map((c) => {
                      const isSelected = c.slug === selectedCompany;
                      return (
                        <button
                          key={c.slug}
                          onClick={() => { onSelectCompany(c.slug); setMoreOpen(false); }}
                          className={[
                            "w-full text-left text-sm px-3 py-2 hover:bg-card cursor-pointer border-none",
                            isSelected ? "font-bold text-ink bg-card" : "font-medium text-ink bg-transparent",
                          ].join(" ")}
                        >
                          {c.canonical_name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {selectedCompany && (
            <button
              onClick={onClearCompany}
              className="text-sm text-ink-muted font-mono underline cursor-pointer bg-transparent border-none ml-1"
            >
              CLEAR
            </button>
          )}
        </div>

        {/* Compare button */}
        <button
          onClick={onOpenCompare}
          className="inline-flex items-center text-md font-bold text-white rounded-pill px-[15px] py-[7px] border-none cursor-pointer shrink-0"
          style={{
            background: "linear-gradient(100deg, oklch(58% 0.16 45), oklch(56% 0.15 320), oklch(56% 0.14 260))",
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true" className="mr-1 -mb-px">
            <path d="M9.01 14H2v2h7.01v3L13 15l-3.99-4v3zm5.98-1v-3H22V8h-7.01V5L11 9l3.99 4z"/>
          </svg>
          Compare
        </button>
      </div>

      {/* Row 2: filter chips */}
      <div
        className="flex items-center gap-3.5 px-[18px] py-[7px] border-b border-rim-faint"
        style={{ background: "oklch(99% 0.002 250 / 0.92)" }}
      >
        {/* Energy type chips */}
        <div className="flex items-center font-mono gap-1 text-md text-ink-muted mr-1">ENERGY TYPE</div>
        <div className="flex items-center gap-1.5">
          {Object.keys(ENERGY_GROUPS).map((group) => {
            const active = energyGroupActive(group);
            const color  = ENERGY_COLORS[group];
            return (
              <button
                key={group}
                onClick={() => toggleEnergyGroup(group)}
                className="text-sm font-medium rounded-pill px-[11px] py-[5px] cursor-pointer transition-all border"
                style={{
                  borderColor: color,
                  background: active ? color : "white",
                  color: active ? "white" : color,
                }}
              >
                {group}
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-rim shrink-0" />

        {/* OECD chips */}
        <div className="flex items-center gap-1 font-mono text-md text-ink-muted mr-1">OECD</div>
        <div className="flex items-center gap-1.5">
          {OECD_OPTIONS.map(({ label, value, color }) => {
            const active = oecdFilter === "all" || oecdFilter === value;
            const isOnly  = oecdFilter === value; // this one is the only active — can't deselect
            return (
              <button
                key={value}
                onClick={() => {
                  if (isOnly) return; // prevent deselecting last
                  if (oecdFilter === "all") {
                    // deactivate this one → show only the other
                    onOecdFilterChange(value === "oecd" ? "non_oecd" : "oecd");
                  } else {
                    // the other is active → reactivate this one → show all
                    onOecdFilterChange("all");
                  }
                }}
                className="text-sm font-medium rounded-pill px-[11px] py-[5px] cursor-pointer transition-all border"
                style={{
                  borderColor: color,
                  background: active ? color : "white",
                  color: active ? "white" : color,
                }}
              >
                {label}
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-rim shrink-0" />

        {/* Status chips */}
        <div className="flex items-center gap-1 font-mono text-md text-ink-muted mr-1">STATUS</div>
        <div className="flex items-center gap-1.5">
          {Object.entries(STATUS_GROUPS).map(([group]) => {
            const active = statusGroupActive(group);
            const bucket = group === "Operating" ? "circle"
              : group === "In development" ? "diamond"
              : "ring";
            return (
              <button
                key={group}
                onClick={() => toggleStatusGroup(group)}
                className={[
                  "flex items-center gap-1.5 text-sm font-medium rounded-pill px-[11px] py-[5px] cursor-pointer transition-all border",
                  active ? "bg-pill text-white border-pill" : "bg-white text-ink border-rim",
                ].join(" ")}
              >
                {bucket === "circle" && (
                  <span
                    className="w-2 h-2 rounded-full"
                    style={{ background: active ? "white" : "oklch(35% 0.01 250)" }}
                  />
                )}
                {bucket === "diamond" && (
                  <span
                    className="w-2 h-2 rotate-45 shrink-0"
                    style={{ background: active ? "white" : "oklch(35% 0.01 250)" }}
                  />
                )}
                {bucket === "ring" && (
                  <span
                    className="w-2 h-2 rounded-full border-[1.5px] shrink-0"
                    style={{ borderColor: active ? "white" : "oklch(35% 0.01 250)" }}
                  />
                )}
                {group}
              </button>
            );
          })}
        </div>

        <div className="w-px h-5 bg-rim shrink-0" />

        {/* Color by chips */}
        <div className="flex items-center gap-1 font-mono text-md text-ink-muted mr-1">COLOR BY</div>
        <div className="flex items-center gap-1.5">
          {(["Energy type", "OECD exposure"] as const).map((label) => {
            const mode: "type" | "oecd" = label === "Energy type" ? "type" : "oecd";
            const active = colorMode === mode;
            return (
              <button
                key={label}
                onClick={() => onColorModeChange(mode)}
                className={[
                  "text-sm font-medium rounded-pill px-[11px] py-[5px] cursor-pointer transition-all border",
                  active ? "bg-pill text-white border-pill" : "bg-white text-ink border-rim",
                ].join(" ")}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
