import type { AssetStatus } from "./Asset";

export interface ReserveLife {
  reserve_life_years: number | null;
  total_reserves_mmboe: number | null;
  avg_annual_production_mboed: number | null;
  non_oecd_reserves_pct: number | null;
  field_count: number;
  fields_equity_weighted: number;
  fields_gross_fallback: number;
  reserves_classification_used: string | null;
}

export interface CleanMaturity {
  maturity_ratio: number | null;
  operating_mw: number | null;
  total_mapped_mw: number | null;
  status_breakdown: Partial<Record<AssetStatus, number>>;
}

export interface BrentSensitivity {
  beta: number;
  r2: number;
  p_value: number;
}

export interface FactorBetas {
  alpha: number;
  alpha_t: number;
  beta_mkt: number;
  beta_mkt_t: number;
  beta_rate: number;
  beta_rate_t: number;
  beta_oil: number;
  beta_oil_t: number;
  r2: number;
  n: number;
}

// One record per month — used to render the company scatter plot.
// x/y axis variables are chosen by the user from the available fields.
export interface MonthlyDataPoint {
  date: string;                 // "YYYY-MM-DD" (month-end)
  stock_excess_return: number;  // company monthly excess return vs risk-free
  brent_pct_change: number;     // % change in Brent crude that month
  d_rate_10y: number;           // change in 10Y Treasury yield (pp)
  mkt_excess_return: number;    // SPY excess return that month
  regime: string;               // sub-period label for color coding
}

export interface CompanyStats {
  canonical_name: string;
  ticker: string | null;
  // Physical asset metrics (from pipeline)
  reserve_life: ReserveLife | null;
  clean_maturity: CleanMaturity | null;
  // Financial metrics (from financial_stats.json — null for non-majors)
  sharpe_ratio: number | null;
  brent_sensitivity: BrentSensitivity | null;
  factor_betas: FactorBetas | null;
  monthly_series: MonthlyDataPoint[];  // empty for non-majors
}
