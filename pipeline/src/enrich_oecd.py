"""
enrich_oecd.py

Adds is_oecd column (bool | null) to both goget_fields and power_facilities
by joining on Country/Area against the oecd_countries.yaml membership list.

  True  → country is an OECD member (structural demand decline per thesis)
  False → country is non-OECD (demand growth per thesis)
  null  → country not found in lookup (neutral / gray on the map)

Inputs:  goget_fields and power_facilities DataFrames
Outputs: same DataFrames with is_oecd column added
"""

import yaml
import pandas as pd
from pathlib import Path

CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"


def _load_oecd_set() -> set[str]:
    cfg = yaml.safe_load((CONFIG_DIR / "oecd_countries.yaml").read_text())
    return {c.lower().strip() for c in cfg["oecd"]}


def enrich_oecd(df: pd.DataFrame, country_col: str = "country") -> pd.DataFrame:
    """Returns df with is_oecd column added. country_col must already exist."""
    oecd_set = _load_oecd_set()
    df = df.copy()

    def classify(val: object) -> bool | None:
        if pd.isna(val):
            return None
        return str(val).strip().lower() in oecd_set

    df["is_oecd"] = df[country_col].map(classify)
    oecd_count = df["is_oecd"].eq(True).sum()
    non_oecd_count = df["is_oecd"].eq(False).sum()
    null_count = df["is_oecd"].isna().sum()
    print(f"  is_oecd: {oecd_count:,} OECD / {non_oecd_count:,} non-OECD / {null_count:,} unknown")
    return df
