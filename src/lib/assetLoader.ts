import type { Filters } from "./types/Filters";
import type { Asset, AssetResponse } from "./types/Asset";
import { getDB } from "./db";
import { slugToCanonical } from "./companyLoader";

// Map display-bucket status labels → raw Parquet status values
export const STATUS_BUCKETS = {
  operating: ["operating"],
  development: ["construction", "pre-construction", "announced", "discovered", "in-development", "exploration"],
  retired: ["cancelled", "shelved", "retired", "mothballed", "abandoned", "decommissioning", "shut-in", "underground gas storage"],
} as const;

export async function loadAssets(filters: Filters): Promise<AssetResponse> {
  // Require at least one company — 182k unconstrained rows can't render on a map
  if (filters.companies.length === 0) {
    return { assets: [], total_count: 0, filtered_count: 0 };
  }

  // Convert slugs → canonical names for list_contains() matching
  const canonicalNames = filters.companies
    .map((s) => slugToCanonical(s))
    .filter((n): n is string => n !== null);

  if (canonicalNames.length === 0) {
    return { assets: [], total_count: 0, filtered_count: 0 };
  }

  const db = await getDB();
  const conn = await db.connect();

  try {
    // Build company filter clause (OR across all selected companies)
    const companyClause = canonicalNames
      .map((n) => `list_contains(matched_companies, ${sqlStr(n)})`)
      .join(" OR ");

    // Optional status filter
    const statusClause =
      filters.statuses.length > 0
        ? `AND status IN (${filters.statuses.map(sqlStr).join(", ")})`
        : "";

    // Optional energy type filter — "Clean" in UI maps to solar+wind+other_clean
    const energyClause =
      filters.energyTypes.length > 0
        ? `AND energy_type IN (${filters.energyTypes.map(sqlStr).join(", ")})`
        : "";

    // Optional OECD filter
    const oecdClause =
      filters.oecdFilter === "oecd"
        ? "AND is_oecd = true"
        : filters.oecdFilter === "non_oecd"
        ? "AND is_oecd = false"
        : "";

    // Determine which sources to include
    const includeGoget =
      filters.sources.length === 0 || filters.sources.includes("GOGET");
    const includePower =
      filters.sources.length === 0 || filters.sources.includes("PowerTracker");

    const parts: string[] = [];

    if (includeGoget) {
      parts.push(`
        SELECT
          unit_id                          AS id,
          'GOGET'                          AS source,
          field_name                       AS name,
          operator                         AS operator,
          latitude                         AS lat,
          longitude                        AS lon,
          country,
          is_oecd,
          energy_type,
          status,
          NULL::DOUBLE                     AS capacity_mw,
          production_start_year::INTEGER   AS start_year,
          matched_companies,
          equity_stakes_json
        FROM goget
        WHERE latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND (${companyClause})
          ${statusClause}
          ${energyClause}
          ${oecdClause}
      `);
    }

    if (includePower) {
      parts.push(`
        SELECT
          'p:' || plant_name || '|' || COALESCE(country, '')  AS id,
          'PowerTracker'                   AS source,
          plant_name                       AS name,
          operators                        AS operator,
          latitude                         AS lat,
          longitude                        AS lon,
          country,
          is_oecd,
          energy_type,
          Status                           AS status,
          capacity_mw,
          start_year::INTEGER              AS start_year,
          matched_companies,
          NULL::VARCHAR                    AS equity_stakes_json
        FROM power
        WHERE latitude IS NOT NULL
          AND longitude IS NOT NULL
          AND (${companyClause})
          ${statusClause}
          ${energyClause}
          ${oecdClause}
      `);
    }

    if (parts.length === 0) {
      return { assets: [], total_count: 0, filtered_count: 0 };
    }

    const sql = parts.join(" UNION ALL ");
    const reader = await conn.runAndReadAll(sql);
    const rows = reader.getRowObjects() as Record<string, unknown>[];

    const assets: Asset[] = rows.map((row) => ({
      id: String(row.id ?? ""),
      source: row.source as Asset["source"],
      name: (row.name as string | null) ?? null,
      operator: (row.operator as string | null) ?? null,
      lat: Number(row.lat),
      lon: Number(row.lon),
      country: String(row.country ?? ""),
      is_oecd: row.is_oecd == null ? null : Boolean(row.is_oecd),
      energy_type: (row.energy_type as Asset["energy_type"]) ?? "oil",
      status: (row.status as Asset["status"]) ?? "operating",
      capacity_mw: row.capacity_mw == null ? null : Number(row.capacity_mw),
      start_year: row.start_year == null ? null : Number(row.start_year),
      companies: ((row.matched_companies as { items?: string[] } | null)?.items ?? []),
      equity_stakes: row.equity_stakes_json
        ? (() => { try { return JSON.parse(row.equity_stakes_json as string) as Record<string, number>; } catch { return null; } })()
        : null,
    }));

    return { assets, total_count: assets.length, filtered_count: assets.length };
  } finally {
    // DuckDBConnection in @duckdb/node-api v1 is garbage-collected; no close() method
  }
}

function sqlStr(s: string): string {
  return `'${s.replace(/'/g, "''")}'`;
}
