"""
run_pipeline.py

Orchestrator: runs all pipeline stages in sequence.
Usage: python pipeline/run_pipeline.py [--force] [--with-financials]

  --force            : re-run even if output files already exist
  --with-financials  : also run financial stats (requires FRED_KEY env var
                       and internet access; produces financial_stats.json)

To add a new company: edit pipeline/config/company_aliases.yaml and re-run.
No code changes required.
"""

import os
import sys
from pathlib import Path

# Ensure project root is on sys.path when run as a script (python pipeline/run_pipeline.py)
sys.path.insert(0, str(Path(__file__).parent.parent))

import argparse

from pipeline.src.validate_inputs import validate_inputs
from pipeline.src.load_goget import load_goget
from pipeline.src.load_power import load_power
from pipeline.src.match_companies import load_aliases, match_companies, write_operator_index
from pipeline.src.compute_reserve_life import compute_reserve_life
from pipeline.src.compute_clean_maturity import compute_clean_maturity
from pipeline.src.enrich_oecd import enrich_oecd
from pipeline.src.write_outputs import write_outputs

OUTPUT_DIR = Path(__file__).parent.parent / "data" / "cleaned"


def run(force: bool = False, with_financials: bool = False) -> None:
    if not force:
        sentinel = OUTPUT_DIR / "goget_fields.parquet"
        if sentinel.exists():
            print("Pipeline outputs already exist. Run with --force to re-run.")
            return

    print("\n── Step 1: Validate inputs ─────────────────────────────────────────")
    validate_inputs()

    print("\n── Step 2: Load raw data ────────────────────────────────────────────")
    goget_fields, goget_production, goget_reserves = load_goget()
    power_facilities = load_power()

    print("\n── Step 3: Enrich OECD ──────────────────────────────────────────────")
    goget_fields = enrich_oecd(goget_fields, country_col="country")
    power_facilities = enrich_oecd(power_facilities, country_col="country")

    print("\n── Step 4: Match companies ──────────────────────────────────────────")
    aliases = load_aliases()
    print("  Processing GOGET fields...")
    goget_fields = match_companies(
        goget_fields, aliases,
        operator_col="operator", owner_col="owners", parent_col="parents"
    )
    print("  Processing Power Tracker facilities...")
    power_facilities = match_companies(
        power_facilities, aliases,
        operator_col="operators", owner_col="owners", parent_col="parents"
    )
    write_operator_index()

    print("\n── Step 5: Compute metrics ──────────────────────────────────────────")
    compute_reserve_life(goget_fields, goget_reserves, goget_production)
    compute_clean_maturity(power_facilities)

    print("\n── Step 6: Write outputs ────────────────────────────────────────────")
    write_outputs(goget_fields, power_facilities, goget_reserves, goget_production)

    if with_financials:
        print("\n── Step 7: Compute financial stats ──────────────────────────────────")
        fred_key = os.environ.get("FRED_KEY")
        if not fred_key:
            print("  WARNING: FRED_KEY not set — skipping financial stats.")
            print("  Set FRED_KEY in your environment or .env file and re-run with --with-financials.")
        else:
            from pipeline.src.compute_financial_stats import compute_financial_stats
            compute_financial_stats(fred_key)

    print("\n✓ Pipeline complete. Outputs in data/cleaned/\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--force", action="store_true",
                        help="Re-run even if outputs already exist")
    parser.add_argument("--with-financials", action="store_true",
                        help="Also compute financial stats (requires FRED_KEY + internet)")
    args = parser.parse_args()
    run(force=args.force, with_financials=args.with_financials)
