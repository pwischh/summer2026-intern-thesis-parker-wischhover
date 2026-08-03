import fs from "fs";
import path from "path";
import type { CompanyStats, MonthlyDataPoint } from "./types/Stats";
import { slugToCanonical } from "./companyLoader";

const DATA_DIR = path.join(process.cwd(), "data", "cleaned");

function readJSON(filename: string) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, filename), "utf-8"));
}

let _reserveLife: Record<string, unknown> | null = null;
let _cleanMaturity: Record<string, unknown> | null = null;
let _financialStats: Record<string, unknown> | null = null;

function rl() {
  return (_reserveLife ??= readJSON("company_reserve_life.json")) as Record<string, unknown>;
}
function cm() {
  return (_cleanMaturity ??= readJSON("company_clean_maturity.json")) as Record<string, unknown>;
}
function fin() {
  return (_financialStats ??= readJSON("financial_stats.json")) as Record<string, unknown>;
}

export async function loadCompanyStats(slug: string): Promise<CompanyStats | null> {
  const canonical = slugToCanonical(slug);
  if (!canonical) return null;

  const reserveData = rl()[canonical] as Record<string, unknown> | undefined;
  const maturityData = cm()[canonical] as Record<string, unknown> | undefined;
  const financialData = fin()[canonical] as Record<string, unknown> | undefined;

  if (!reserveData && !maturityData) return null;

  const reserve_life = reserveData
    ? {
        reserve_life_years: reserveData.reserve_life_years as number | null,
        total_reserves_mmboe: reserveData.total_reserves_mmboe as number | null,
        avg_annual_production_mboed: reserveData.avg_annual_production_mboed as number | null,
        non_oecd_reserves_pct: reserveData.non_oecd_reserves_pct as number | null,
        field_count: reserveData.field_count as number,
        fields_equity_weighted: reserveData.fields_equity_weighted as number,
        fields_gross_fallback: reserveData.fields_gross_fallback as number,
        reserves_classification_used: reserveData.reserves_classification_used as string | null,
      }
    : null;

  const clean_maturity = maturityData
    ? {
        maturity_ratio: maturityData.maturity_ratio as number | null,
        operating_mw: maturityData.operating_mw as number | null,
        total_mapped_mw: maturityData.total_mapped_mw as number | null,
        status_breakdown: maturityData.status_breakdown as Record<string, number>,
      }
    : null;

  const fin_d = financialData as Record<string, unknown> | undefined;

  return {
    canonical_name: canonical,
    ticker: (fin_d?.ticker as string | null) ?? null,
    reserve_life,
    clean_maturity,
    sharpe_ratio: (fin_d?.sharpe_ratio as number | null) ?? null,
    factor_betas: (fin_d?.factor_betas as CompanyStats["factor_betas"]) ?? null,
    brent_sensitivity: (fin_d?.brent_sensitivity as CompanyStats["brent_sensitivity"]) ?? null,
    // monthly_series is heavy (~130 records/company) and only needed by the
    // Sensitivity tab — served separately via /api/stats/[company]/sensitivity
    monthly_series: [],
  };
}

export async function loadCompanySensitivity(slug: string): Promise<MonthlyDataPoint[] | null> {
  const canonical = slugToCanonical(slug);
  if (!canonical) return null;
  const fin_d = fin()[canonical] as Record<string, unknown> | undefined;
  return (fin_d?.monthly_series as MonthlyDataPoint[]) ?? [];
}
