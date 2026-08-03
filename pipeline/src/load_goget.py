"""
load_goget.py

Reads the GOGET Excel file (three sheets) into cleaned DataFrames.

Transformations:
  - Field-level main data: standardize key column names; retain rows with null
    lat/lon (they contribute to reserve life via Unit ID join).
  - Field-level production data: filter to Data Year <= 2024 (strip forward
    capacity estimates); keep 2020-2024 actuals. Converts all quantities to
    million boe using fuel-type-aware unit conversion.
  - Field-level reserves data: apply reserve_life_priority.yaml hierarchy —
    for each Unit ID, keep only the highest-priority classification row.
    Converts all quantities to million boe.

Returns: (goget_fields, goget_production, goget_reserves) DataFrames
"""

import yaml
import pandas as pd
from pathlib import Path

RAW_DIR = Path(__file__).parents[2] / "data" / "raw"
CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"
GOGET_FILE = RAW_DIR / "Global-Oil-and-Gas-Extraction-Tracker-March-2026.xlsx"

# Unit conversion: gas m³ → boe (1 m³ ≈ 0.006289 boe via 1 BOE = 5,614.6 SCF)
M3_GAS_TO_BOE = 35.315 / 5615.0
# Oil m³ → boe (1 m³ oil = 6.2898 bbl)
M3_OIL_TO_BOE = 6.2898

GAS_FUEL_TERMS = {"gas", "coal seam gas", "associated gas", "sales gas",
                  "nonassociated gas", "natural gas", "coalbed methane"}


def _is_gas(fuel_description: str) -> bool:
    if pd.isna(fuel_description):
        return False
    return any(term in str(fuel_description).lower() for term in GAS_FUEL_TERMS)


def _to_million_boe(qty: float, units: str, fuel: str) -> float | None:
    """Convert a quantity to million boe. Returns None if units are unrecognised."""
    if pd.isna(qty) or pd.isna(units):
        return None
    u = str(units).strip()
    if "boe" in u:
        return float(qty)
    if "bbl" in u:
        return float(qty)  # 1 bbl oil = 1 boe
    if "m³" in u or "m3" in u.lower():
        factor = M3_GAS_TO_BOE if _is_gas(fuel) else M3_OIL_TO_BOE
        return float(qty) * factor
    return None


def _load_reserve_priority() -> dict[str, int]:
    """Returns label → priority_index mapping (lower index = higher priority)."""
    cfg = yaml.safe_load((CONFIG_DIR / "reserve_life_priority.yaml").read_text())
    label_to_priority: dict[str, int] = {}
    for idx, tier in enumerate(cfg["priority_order"]):
        for label in cfg["label_mappings"].get(tier, []):
            label_to_priority[label] = idx
    return label_to_priority


def _load_energy_type_map() -> dict[str, str]:
    """Returns fuel_type_value → canonical energy_type for GOGET."""
    cfg = yaml.safe_load((CONFIG_DIR / "energy_type_map.yaml").read_text())
    result: dict[str, str] = {}
    for canonical, fuel_values in cfg.get("goget_fuel_map", {}).items():
        for v in fuel_values:
            result[v.lower()] = canonical
    return result


def load_goget() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    xl = pd.ExcelFile(GOGET_FILE)

    # ── Main data ─────────────────────────────────────────────────────────────
    fields = pd.read_excel(xl, sheet_name="Field-level main data", )
    fields = fields.rename(columns={
        "Unit ID": "unit_id",
        "Unit Name": "field_name",
        "Country/Area": "country",
        "Fuel type": "fuel_type",
        "Owner(s)": "owners",
        "Parent(s)": "parents",
        "Latitude": "latitude",
        "Longitude": "longitude",
        "Production start year": "production_start_year",
    })
    fields.columns = [c.lower().replace(" ", "_").replace("(", "").replace(")", "")
                      if c not in {"unit_id", "field_name", "country", "fuel_type",
                                   "owners", "parents", "latitude", "longitude",
                                   "status", "operator", "production_start_year"}
                      else c
                      for c in fields.columns]

    energy_map = _load_energy_type_map()
    fields["energy_type"] = (
        fields["fuel_type"].str.lower().str.strip().map(energy_map)
    )

    print(f"  GOGET fields: {len(fields):,} rows")

    # ── Reserves data ─────────────────────────────────────────────────────────
    reserves_raw = pd.read_excel(xl, sheet_name="Field-level reserves data",
                                 )
    reserves_raw = reserves_raw.rename(columns={
        "Unit ID": "unit_id",
        "Fuel description": "fuel_description",
        "Reserves classification": "reserves_classification",
        "Quantity (converted)": "quantity",
        "Units (converted)": "units",
    })

    # Convert to million boe
    reserves_raw["quantity_mmboe"] = reserves_raw.apply(
        lambda r: _to_million_boe(r["quantity"], r["units"], r["fuel_description"]),
        axis=1,
    )

    # Apply priority: keep only highest-priority row per Unit ID
    label_priority = _load_reserve_priority()
    reserves_raw["_priority"] = reserves_raw["reserves_classification"].map(label_priority)
    reserves_raw = reserves_raw.dropna(subset=["_priority", "quantity_mmboe"])
    reserves_raw = (
        reserves_raw.sort_values("_priority")
        .groupby("unit_id", as_index=False)
        .first()
    )
    reserves = reserves_raw[["unit_id", "fuel_description", "reserves_classification",
                              "quantity_mmboe"]].copy()

    print(f"  GOGET reserves: {len(reserves):,} unique Unit IDs with classifiable reserves")

    # ── Production data ────────────────────────────────────────────────────────
    production_raw = pd.read_excel(xl, sheet_name="Field-level production data",
                                   )
    production_raw = production_raw.rename(columns={
        "Unit ID": "unit_id",
        "Fuel description": "fuel_description",
        "Quantity (converted)": "quantity",
        "Units (converted)": "units",
        "Data Year": "data_year",
    })

    production_raw["data_year"] = pd.to_numeric(production_raw["data_year"],
                                                 errors="coerce")
    production = production_raw[production_raw["data_year"].between(2020, 2024)].copy()

    production["quantity_mmboe_y"] = production.apply(
        lambda r: _to_million_boe(r["quantity"], r["units"], r["fuel_description"]),
        axis=1,
    )
    production = production.dropna(subset=["quantity_mmboe_y"])
    production = production[["unit_id", "data_year", "fuel_description",
                              "quantity_mmboe_y"]].copy()

    print(f"  GOGET production: {len(production):,} rows (2020–2024)")

    return fields, production, reserves
