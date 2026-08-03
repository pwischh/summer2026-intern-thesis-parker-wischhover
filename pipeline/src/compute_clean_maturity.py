"""
compute_clean_maturity.py

Computes the Clean Energy Maturity Ratio per company from Power Tracker data.
Groups power_facilities by matched_companies and status.

Per-company calculation:
  operating_mw    = sum of Capacity (MW) where status == "Operating"
                    and energy_type in {solar, wind, other_clean}
  total_mapped_mw = sum for all clean energy facilities regardless of status
  maturity_ratio  = operating_mw / total_mapped_mw

Companies with zero matched clean facilities (e.g. ExxonMobil) are included
explicitly with null ratio and zero MW so the API layer never needs to handle
a missing key as a special case.

Outputs: data/cleaned/company_clean_maturity.json
"""

import json
import yaml
import pandas as pd
from pathlib import Path

OUTPUT_DIR = Path(__file__).parents[2] / "data" / "cleaned"
CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"

CLEAN_TYPES = {"solar", "wind", "other_clean"}

def compute_clean_maturity(power_facilities: pd.DataFrame) -> dict:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Seed result with all known companies so none are silently absent
    cfg = yaml.safe_load((CONFIG_DIR / "company_aliases.yaml").read_text())

    # Work only with clean energy rows attributed to at least one company
    clean = power_facilities[
        power_facilities["energy_type"].isin(CLEAN_TYPES)
    ].copy()

    # Explode so each row appears once per company
    clean_exp = clean.explode("matched_companies").rename(
        columns={"matched_companies": "company"}
    )
    clean_exp = clean_exp[
        clean_exp["company"].notna() & (clean_exp["company"] != "")
    ]

    # All statuses that appear across any clean facility — used to zero-fill breakdowns
    all_statuses = sorted(clean_exp["Status"].dropna().unique().tolist())
    zero_breakdown = {s: 0.0 for s in all_statuses}

    null_entry = {
        "maturity_ratio": 0.0,
        "operating_mw": 0.0,
        "total_mapped_mw": 0.0,
        "status_breakdown": dict(zero_breakdown),
    }
    result: dict = {c["canonical_name"]: dict(null_entry) for c in cfg["companies"]}
    # Each company gets its own copy of zero_breakdown (avoid shared dict mutation)
    for name in result:
        result[name]["status_breakdown"] = dict(zero_breakdown)

    for company, grp in clean_exp.groupby("company"):
        total_mw = grp["capacity_mw"].sum(min_count=1)
        operating_mw = grp.loc[
            grp["Status"] == "operating", "capacity_mw"
        ].sum(min_count=1)

        maturity_ratio = (
            float(operating_mw / total_mw)
            if pd.notna(total_mw) and pd.notna(operating_mw) and total_mw > 0
            else 0.0
        )

        # Status breakdown — start from zero_breakdown so all statuses present
        status_breakdown = dict(zero_breakdown)
        computed = (
            grp.groupby("Status")["capacity_mw"]
            .sum()
            .dropna()
            .round(1)
            .to_dict()
        )
        status_breakdown.update({k: float(v) for k, v in computed.items()})

        result[company] = {
            "maturity_ratio": round(maturity_ratio, 4),
            "operating_mw": round(float(operating_mw), 1) if pd.notna(operating_mw) else 0.0,
            "total_mapped_mw": round(float(total_mw), 1) if pd.notna(total_mw) else 0.0,
            "status_breakdown": status_breakdown,
        }

    (OUTPUT_DIR / "company_clean_maturity.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False)
    )
    print(f"  company_clean_maturity.json: {len(result)} companies")
    return result
