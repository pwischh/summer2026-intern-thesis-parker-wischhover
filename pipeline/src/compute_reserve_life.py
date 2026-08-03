"""
compute_reserve_life.py

Computes the Reserve Life Index (reserves ÷ annual production) per company
from GOGET field-level data. Joins goget_fields → goget_reserves →
goget_production on unit_id.

All quantities are equity-weighted using the stake parsed from Owner(s) by
match_companies.py (~94-99% coverage for the five majors). Rows where no
stake was found in Owner(s) default to 1.0 (gross attributed).

Per-company calculation:
  total_reserves     = sum of (reserves_mmboe × stake) across attributed fields
  avg_annual_prod    = sum of (mean_2020-2024_prod × stake) across attributed fields
  reserve_life_years = total_reserves / avg_annual_prod (in years)
  non_oecd_pct       = equity-weighted reserves in non-OECD fields / total_reserves

Outputs: data/cleaned/company_reserve_life.json
"""

import json
import pandas as pd
from pathlib import Path

OUTPUT_DIR = Path(__file__).parents[2] / "data" / "cleaned"


def compute_reserve_life(
    goget_fields: pd.DataFrame,
    goget_reserves: pd.DataFrame,
    goget_production: pd.DataFrame,
) -> dict:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    # Explode matched_companies so each field appears once per attributed company,
    # bringing equity_stakes along for the stake lookup
    fields_exp = goget_fields[["unit_id", "matched_companies", "equity_stakes",
                                "is_oecd"]].copy()
    fields_exp = fields_exp.explode("matched_companies").rename(
        columns={"matched_companies": "company"}
    )
    fields_exp = fields_exp[fields_exp["company"].notna() & (fields_exp["company"] != "")]

    # Resolve equity stake: parsed percentage if available, else 1.0 (gross)
    fields_exp["stake"] = fields_exp.apply(
        lambda r: (r["equity_stakes"] or {}).get(r["company"], 1.0),
        axis=1,
    )

    # Join reserves and apply stake
    res_join = fields_exp.merge(
        goget_reserves[["unit_id", "quantity_mmboe", "reserves_classification"]],
        on="unit_id", how="left"
    )
    res_join["wtd_reserves_mmboe"] = res_join["quantity_mmboe"] * res_join["stake"]

    # Average annual production 2020-2024 per unit_id, then apply stake
    prod_avg = (
        goget_production.groupby("unit_id")["quantity_mmboe_y"]
        .mean()
        .reset_index()
        .rename(columns={"quantity_mmboe_y": "avg_prod_mmboe_y"})
    )
    full_join = res_join.merge(prod_avg, on="unit_id", how="left")
    full_join["wtd_prod_mmboe_y"] = full_join["avg_prod_mmboe_y"] * full_join["stake"]

    result: dict = {}
    for company, grp in full_join.groupby("company"):
        total_reserves = grp["wtd_reserves_mmboe"].sum(min_count=1)
        avg_annual_prod = grp["wtd_prod_mmboe_y"].sum(min_count=1)

        # A production denominator near zero (an equity stake in a field with
        # negligible current output relative to its booked reserves) blows the
        # ratio up to an uninformative value — e.g. 8,000+ "years". Every company
        # with a real producing E&P portfolio in this dataset clears 10 mboed;
        # below 1.0 the ratio isn't measuring anything, so treat it as unknown.
        reserve_life = (
            float(total_reserves / avg_annual_prod)
            if pd.notna(total_reserves) and pd.notna(avg_annual_prod)
            and avg_annual_prod >= 1.0
            else None
        )

        # Equity-weighted non-OECD reserves share
        has_reserves = grp["wtd_reserves_mmboe"].notna()
        non_oecd_reserves = grp.loc[
            has_reserves & (grp["is_oecd"] == False), "wtd_reserves_mmboe"
        ].sum(min_count=1)
        non_oecd_pct = (
            float(non_oecd_reserves / total_reserves)
            if pd.notna(non_oecd_reserves) and pd.notna(total_reserves)
            and total_reserves > 0
            else None
        )

        classification_used = (
            grp["reserves_classification"].value_counts().index[0]
            if not grp["reserves_classification"].dropna().empty
            else None
        )

        # Track how many fields had explicit stake data vs gross fallback
        fields_with_stake = int((grp["stake"] < 1.0).sum())
        fields_gross = int((grp["stake"] == 1.0).sum())

        result[company] = {
            "reserve_life_years": round(reserve_life, 2) if reserve_life else None,
            "total_reserves_mmboe": round(float(total_reserves), 1)
                                    if pd.notna(total_reserves) else None,
            "avg_annual_production_mboed": round(float(avg_annual_prod), 1)
                                           if pd.notna(avg_annual_prod) else None,
            "non_oecd_reserves_pct": round(non_oecd_pct, 4) if non_oecd_pct else None,
            "field_count": int(grp["unit_id"].nunique()),
            "fields_equity_weighted": fields_with_stake,
            "fields_gross_fallback": fields_gross,
            "reserves_classification_used": str(classification_used)
                                            if classification_used else None,
        }

    (OUTPUT_DIR / "company_reserve_life.json").write_text(
        json.dumps(result, indent=2, ensure_ascii=False)
    )
    print(f"  company_reserve_life.json: {len(result)} companies")
    return result
