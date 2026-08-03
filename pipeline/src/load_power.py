"""
load_power.py

Reads the Global Integrated Power Tracker Excel file into a cleaned DataFrame.
All 182,428 rows are retained — filtering happens at query time in the API layer.

Transformations:
  - Start year: pd.to_numeric(errors="coerce") to handle int/string mix;
    values > 2030 → pd.NA (789 confirmed data entry errors, e.g. year 2925).
  - Capacity (MW): coerce to numeric, preserve nulls.
  - energy_type: apply energy_type_map.yaml → canonical 6-way type column.
    Unmapped types are logged as warnings and stored as null.
  - Rename ownership columns: Operator(s)→operators, Owner(s)→owners,
    Parent(s)→parents. Country/area → country.

Returns: power_facilities DataFrame (182,428 rows)
"""

import yaml
import pandas as pd
from pathlib import Path

RAW_DIR = Path(__file__).parents[2] / "data" / "raw"
CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"
POWER_FILE = RAW_DIR / "Global-Integrated-Power-March-2026-II.xlsx"


def _load_energy_type_map() -> dict[str, str]:
    """Returns lowercase Type value → canonical energy_type string."""
    cfg = yaml.safe_load((CONFIG_DIR / "energy_type_map.yaml").read_text())
    result: dict[str, str] = {}
    for canonical, type_values in cfg.get("mappings", {}).items():
        for v in type_values:
            result[v.lower()] = canonical
    return result


def load_power() -> pd.DataFrame:
    xl = pd.ExcelFile(POWER_FILE)
    df = pd.read_excel(xl, sheet_name="Power facilities")

    df = df.rename(columns={
        "Country/area": "country",
        "Operator(s)": "operators",
        "Owner(s)": "owners",
        "Parent(s)": "parents",
        "Capacity (MW)": "capacity_mw",
        "Start year": "start_year",
        "Latitude": "latitude",
        "Longitude": "longitude",
        "Plant / Project name": "plant_name",
    })

    # Clean start_year: coerce to numeric, null out clearly bad values
    df["start_year"] = pd.to_numeric(df["start_year"], errors="coerce")
    df.loc[df["start_year"] > 2030, "start_year"] = pd.NA

    # Clean capacity
    df["capacity_mw"] = pd.to_numeric(df["capacity_mw"], errors="coerce")

    # Normalize Status: collapse "cancelled - inferred 4 y" → "cancelled",
    # "shelved - inferred 2 y" → "shelved", lowercase everything
    df["Status"] = (
        df["Status"].str.lower().str.strip()
        .str.replace(r"\s*-\s*inferred.*", "", regex=True)
    )

    # Map Type → canonical energy_type
    energy_map = _load_energy_type_map()
    df["energy_type"] = df["Type"].str.lower().str.strip().map(energy_map)

    unmapped = df[df["energy_type"].isna()]["Type"].dropna().unique()
    if len(unmapped) > 0:
        print(f"  WARNING: {len(unmapped)} unmapped Power Tracker Type values: "
              f"{unmapped[:5].tolist()}{'...' if len(unmapped) > 5 else ''}")

    print(f"  Power Tracker: {len(df):,} rows loaded")
    return df
