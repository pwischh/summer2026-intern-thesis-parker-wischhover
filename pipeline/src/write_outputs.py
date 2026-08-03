"""
write_outputs.py

Writes all final pipeline outputs to data/cleaned/. Called last by run_pipeline.py.

Parquet files (via pyarrow):
  goget_fields.parquet       — all GOGET rows (includes null-coord rows)
  power_facilities.parquet   — all Power Tracker rows

JSON files:
  company_reserve_life.json      — R/P ratio per company (written by compute_reserve_life)
  company_clean_maturity.json    — maturity ratio per company (written by compute_clean_maturity)
  operator_index.json            — all raw operator strings (written by match_companies)
  company_aliases_export.json    — canonical company list for UI selector

Inputs:  all cleaned DataFrames + pre-computed dicts from earlier modules
Outputs: 6 files written to data/cleaned/
"""

import json
import yaml
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
from pathlib import Path

OUTPUT_DIR = Path(__file__).parents[2] / "data" / "cleaned"
CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"

# Columns to include in the goget Parquet for the API layer.
# equity_stakes_json: dict {canonical_name: stake_pct} serialized as JSON string so
# callers can compute wtd_reserves = quantity_mmboe * stakes[company] without re-joining.
GOGET_COLUMNS = [
    "unit_id", "field_name", "fuel_type", "energy_type", "country", "is_oecd",
    "status", "operator", "owners", "parents", "latitude", "longitude",
    "matched_companies", "production_start_year",
    "quantity_mmboe", "reserves_classification", "avg_prod_mmboe_y",
    "equity_stakes_json",
]

# Columns to include in the power Parquet for the API layer
POWER_COLUMNS = [
    "Type", "plant_name", "energy_type", "country", "is_oecd",
    "Status", "capacity_mw", "start_year", "operators", "owners", "parents",
    "latitude", "longitude", "matched_companies",
]


def _df_to_parquet(df: pd.DataFrame, cols: list[str], path: Path) -> None:
    available = [c for c in cols if c in df.columns]
    subset = df[available].copy()

    # Convert matched_companies lists to plain Python lists for pyarrow
    if "matched_companies" in subset.columns:
        subset["matched_companies"] = subset["matched_companies"].apply(
            lambda x: list(x) if isinstance(x, (list, set)) else []
        )

    table = pa.Table.from_pandas(subset, preserve_index=False)
    pq.write_table(table, path, compression="snappy")
    print(f"  {path.name}: {len(df):,} rows → {path}")


def write_outputs(
    goget_fields: pd.DataFrame,
    power_facilities: pd.DataFrame,
    goget_reserves: pd.DataFrame | None = None,
    goget_production: pd.DataFrame | None = None,
) -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    goget_out = goget_fields.copy()

    # Serialize equity_stakes dict → JSON string for Parquet storage
    if "equity_stakes" in goget_out.columns:
        goget_out["equity_stakes_json"] = goget_out["equity_stakes"].apply(
            lambda d: json.dumps(d) if isinstance(d, dict) and d else None
        )

    # Join gross reserves per field
    if goget_reserves is not None:
        res_cols = goget_reserves[["unit_id", "quantity_mmboe", "reserves_classification"]]
        goget_out = goget_out.merge(res_cols, on="unit_id", how="left")

    # Join avg 2020-2024 production per field
    if goget_production is not None:
        prod_avg = (
            goget_production.groupby("unit_id")["quantity_mmboe_y"]
            .mean()
            .reset_index()
            .rename(columns={"quantity_mmboe_y": "avg_prod_mmboe_y"})
        )
        goget_out = goget_out.merge(prod_avg, on="unit_id", how="left")

    _df_to_parquet(goget_out, GOGET_COLUMNS, OUTPUT_DIR / "goget_fields.parquet")
    _df_to_parquet(power_facilities, POWER_COLUMNS, OUTPUT_DIR / "power_facilities.parquet")

    # Export company list for UI selector
    cfg = yaml.safe_load((CONFIG_DIR / "company_aliases.yaml").read_text())
    company_export = [
        {
            "canonical_name": c["canonical_name"],
            "slug": c.get("slug", c["canonical_name"].lower().replace(" ", "")),
            "ticker": c.get("ticker"),
            "is_major": c.get("is_major", False),
        }
        for c in cfg["companies"]
    ]
    (OUTPUT_DIR / "company_aliases_export.json").write_text(
        json.dumps(company_export, indent=2, ensure_ascii=False)
    )
    print(f"  company_aliases_export.json: {len(company_export)} companies")
