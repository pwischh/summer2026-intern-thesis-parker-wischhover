export type EnergyType = "oil" | "gas" | "solar" | "wind" | "coal" | "other_clean";

export type AssetStatus =
    "operating"
  | "pre-construction"
  | "announced"
  | "cancelled"
  | "shelved"
  | "retired"
  | "mothballed"
  | "construction"
  | "in-development"
  | "discovered"
  | "abandoned"
  | "decommissioning"
  | "exploration"
  | "shut-in";

export type AssetSource = "GOGET" | "PowerTracker";

export interface Asset {
  id: string;
  source: AssetSource;
  name: string | null;        // facility display name for tooltip
  operator: string | null;    // operator string for tooltip
  lat: number;
  lon: number;
  country: string;
  is_oecd: boolean | null;
  energy_type: EnergyType;
  status: AssetStatus;
  start_year: number | null;  // PowerTracker: commission year; null = unknown
  capacity_mw: number | null; // PowerTracker only
  companies: string[];        // matched company canonical names
  equity_stakes: Record<string, number> | null; // GOGET only: {company → 0–1 stake}
}

export interface AssetResponse {
  assets: Asset[];
  total_count: number;
  filtered_count: number;
}
