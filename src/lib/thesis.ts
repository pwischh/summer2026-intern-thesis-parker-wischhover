import { getDB } from "./db";
import { slugToCanonical } from "./companyLoader";

export const THESIS = `
  The traditional energy companies positioned to survive decarbonization are those
  whose returns are structural rather than time regime dependent, with low-cost
  reserves, financial flexibility, and clean energy investments that clear their
  cost of capital without subsidy. Most index-level clean and traditional energy
  remains uninvestable on a standalone basis, valuable only where specific segments
  already generate real returns. By this test, disciplined low-cost operators
  aligned with growing markets are built to endure, while companies concentrated
  in shrinking developed markets or that chased the transition at its peak are
  the most exposed.
`.trim();

interface FieldSnapshot {
  field_name: string;
  country: string;
  is_oecd: boolean | null;
  energy_type: string;
  status: string;
  avg_prod_mmboe_y: number | null;
  quantity_mmboe: number | null;
}

// Fetches two curated sets of fields per company for AI context:
//   1. Top 5 fields by avg annual production (2020–2024), with production numbers
//   2. Up to 3 cancelled/shelved clean power sites (signals "chased the transition")
export async function getFieldSnapshot(slug: string): Promise<FieldSnapshot[]> {
  const canonical = slugToCanonical(slug);
  if (!canonical) return [];

  const db = await getDB();
  const conn = await db.connect();

  try {
    const name = canonical.replace(/'/g, "''");

    const topByProduction = await conn.runAndReadAll(`
      SELECT
        field_name,
        country,
        is_oecd,
        energy_type,
        status,
        avg_prod_mmboe_y,
        quantity_mmboe
      FROM goget
      WHERE list_contains(matched_companies, '${name}')
        AND avg_prod_mmboe_y IS NOT NULL
        AND field_name IS NOT NULL
      ORDER BY avg_prod_mmboe_y DESC
      LIMIT 5
    `);

    const cancelledClean = await conn.runAndReadAll(`
      SELECT
        plant_name         AS field_name,
        country,
        is_oecd,
        energy_type,
        Status             AS status,
        NULL::DOUBLE       AS avg_prod_mmboe_y,
        NULL::DOUBLE       AS quantity_mmboe
      FROM power
      WHERE list_contains(matched_companies, '${name}')
        AND Status IN ('cancelled', 'shelved')
        AND energy_type IN ('solar', 'wind', 'other_clean')
        AND plant_name IS NOT NULL
      LIMIT 3
    `);

    return [
      ...(topByProduction.getRowObjects() as unknown as FieldSnapshot[]),
      ...(cancelledClean.getRowObjects() as unknown as FieldSnapshot[]),
    ];
  } finally {
    // DuckDBConnection in @duckdb/node-api v1 is garbage-collected; no close() method
  }
}

export function companyFactsString(stats: {
  canonical_name: string;
  reserve_life?: {
    reserve_life_years: number | null;
    non_oecd_reserves_pct: number | null;
    total_reserves_mmboe: number | null;
    avg_annual_production_mboed: number | null;
  } | null;
  clean_maturity?: {
    maturity_ratio: number | null;
    total_mapped_mw: number | null;
    operating_mw: number | null;
  } | null;
  sharpe_ratio?: number | null;
  brent_sensitivity?: { beta: number; r2: number } | null;
  factor_betas?: {
    alpha: number;
    beta_mkt: number;
    beta_oil: number;
    beta_rate: number;
  } | null;
}): string {
  const lines: string[] = [`Company: ${stats.canonical_name}`];

  const rl = stats.reserve_life;
  if (rl) {
    if (rl.reserve_life_years != null)
      lines.push(`Reserve life: ${rl.reserve_life_years.toFixed(1)} years`);
    if (rl.total_reserves_mmboe != null)
      lines.push(`Total reserves: ${rl.total_reserves_mmboe.toFixed(0)} MMboe`);
    if (rl.avg_annual_production_mboed != null)
      lines.push(`Avg annual production: ${rl.avg_annual_production_mboed.toFixed(0)} Mboed`);
    if (rl.non_oecd_reserves_pct != null)
      lines.push(`Non-OECD reserves: ${(rl.non_oecd_reserves_pct * 100).toFixed(0)}%`);
  }

  const cm = stats.clean_maturity;
  if (cm && cm.total_mapped_mw != null && cm.total_mapped_mw > 0) {
    lines.push(
      `Clean power maturity: ${(cm.maturity_ratio ?? 0) * 100 > 0 ? ((cm.maturity_ratio ?? 0) * 100).toFixed(1) + "%" : "0%"} operating` +
      ` (${cm.operating_mw?.toFixed(0) ?? 0} of ${cm.total_mapped_mw.toFixed(0)} MW)`
    );
  } else {
    lines.push("Clean power: no mapped clean capacity");
  }

  if (stats.sharpe_ratio != null)
    lines.push(`Sharpe ratio (2015–2025): ${stats.sharpe_ratio.toFixed(2)}`);
  if (stats.brent_sensitivity)
    lines.push(
      `Brent sensitivity β: ${stats.brent_sensitivity.beta.toFixed(3)} ` +
      `(R²=${stats.brent_sensitivity.r2.toFixed(2)})`
    );
  if (stats.factor_betas)
    lines.push(
      `Factor betas — market: ${stats.factor_betas.beta_mkt.toFixed(2)}, ` +
      `oil: ${stats.factor_betas.beta_oil.toFixed(2)}, ` +
      `rate: ${stats.factor_betas.beta_rate.toFixed(2)}, ` +
      `alpha: ${stats.factor_betas.alpha.toFixed(4)}`
    );

  return lines.join("\n");
}

export function fieldSnapshotString(fields: FieldSnapshot[]): string {
  if (fields.length === 0) return "";
  const production = fields.filter((f) => f.avg_prod_mmboe_y != null);
  const cancelled = fields.filter((f) => f.avg_prod_mmboe_y == null);

  const lines: string[] = [];

  if (production.length > 0) {
    lines.push("Top fields by production (MMboe/year):");
    for (const f of production) {
      const oecd = f.is_oecd == null ? "?" : f.is_oecd ? "OECD" : "non-OECD";
      lines.push(
        `  - ${f.field_name} | ${f.country} | ${oecd} | ${f.energy_type} | ` +
        `${f.avg_prod_mmboe_y!.toFixed(1)} MMboe/yr avg production`
      );
    }
  }

  if (cancelled.length > 0) {
    lines.push("Notable cancelled/shelved clean power sites:");
    for (const f of cancelled) {
      const oecd = f.is_oecd == null ? "?" : f.is_oecd ? "OECD" : "non-OECD";
      lines.push(`  - ${f.field_name} | ${f.country} | ${oecd} | ${f.energy_type} | ${f.status}`);
    }
  }

  return lines.join("\n");
}
