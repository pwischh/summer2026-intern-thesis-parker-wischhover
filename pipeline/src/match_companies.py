"""
match_companies.py

Pure function: takes a DataFrame and the parsed company_aliases.yaml config,
returns the DataFrame with:
  matched_companies — list of canonical names this row is attributed to
  equity_stakes     — dict of {canonical_name: stake (0.0-1.0)} parsed from Owner(s)

Matching algorithm per row:
  1. Concatenate operators / owners / parents (lowercase), space-padded and
     pipe-joined so per-segment boundary matching works (e.g. " BP ").
  2. For each company: check operator_terms as substrings in the full concat.
  3. Separately check parent_terms against the parents field only.
  4. If either match found: check blocklist — reject if any blocklist entry
     appears anywhere in the concatenated string.
  5. No matches → matched_companies: [], equity_stakes: {}.

Stake extraction (Owner(s) field only, ~97% coverage):
  Owner(s) format: "Shell plc [23%]; Saudi Aramco [77%]"
  For each matched company, find its segment in Owner(s) and extract [X%].
  Falls back to stake=1.0 (gross) if the company isn't found in Owner(s).
  [0%] entries are preserved as 0.0 — divested interests contribute 0 reserves.

Side effect: updates a module-level operator set. Call write_operator_index()
after processing both DataFrames to write operator_index.json.
"""

import json
import re
import yaml
import pandas as pd
from pathlib import Path
from typing import Any

CONFIG_DIR = Path(__file__).parents[2] / "pipeline" / "config"
OUTPUT_DIR = Path(__file__).parents[2] / "data" / "cleaned"

_operator_set: set[str] = set()
_PCT_RE = re.compile(r'\[(\d+\.?\d*)\s*%\]')


def load_aliases() -> list[dict[str, Any]]:
    cfg = yaml.safe_load((CONFIG_DIR / "company_aliases.yaml").read_text())
    return cfg["companies"]


def _build_concat(operators: Any, owners: Any, parents: Any) -> str:
    parts = []
    for val in (operators, owners, parents):
        if val and not (isinstance(val, float) and pd.isna(val)):
            parts.append(str(val).strip())
    return " " + " | ".join(parts).lower() + " "


def _match_row(concat: str, parents_lower: str, company: dict[str, Any]) -> bool:
    operator_terms = company.get("operator_terms", [])
    parent_terms = company.get("parent_terms", [])
    blocklist = company.get("blocklist", [])

    op_match = any(term.lower() in concat for term in operator_terms)
    parent_match = any(term.lower() in parents_lower for term in parent_terms)

    if not (op_match or parent_match):
        return False
    if any(entry.lower() in concat for entry in blocklist):
        return False
    return True


def _extract_stake(owner_string: Any, company: dict[str, Any]) -> float | None:
    """
    Find this company's equity stake in the Owner(s) string.
    Returns float 0.0-1.0, or None if the company isn't found in Owner(s).
    """
    if not owner_string or (isinstance(owner_string, float) and pd.isna(owner_string)):
        return None

    all_terms = company.get("operator_terms", []) + company.get("parent_terms", [])
    blocklist = company.get("blocklist", [])

    for segment in str(owner_string).split(";"):
        seg_lower = segment.lower()

        if not any(term.lower().strip() in seg_lower for term in all_terms):
            continue
        if any(entry.lower() in seg_lower for entry in blocklist):
            continue

        m = _PCT_RE.search(segment)
        if m:
            return float(m.group(1)) / 100.0

    return None


def match_companies(
    df: pd.DataFrame,
    aliases: list[dict[str, Any]],
    operator_col: str = "operators",
    owner_col: str = "owners",
    parent_col: str = "parents",
) -> pd.DataFrame:
    """
    Returns df with matched_companies (list) and equity_stakes (dict) columns added.
    Also accumulates raw operator strings into the module-level _operator_set.
    """
    df = df.copy()

    def process_row(row: pd.Series) -> tuple[list[str], dict[str, float]]:
        op = row.get(operator_col, "")
        own = row.get(owner_col, "")
        par = row.get(parent_col, "")

        for val in (op, own, par):
            if val and not (isinstance(val, float) and pd.isna(val)):
                for part in re.split(r";|,", str(val)):
                    stripped = part.strip()
                    if stripped:
                        _operator_set.add(stripped)

        concat = _build_concat(op, own, par)
        par_lower = (" " + str(par).lower() + " ") if par else ""

        matches: list[str] = []
        stakes: dict[str, float] = {}

        for company in aliases:
            if not company.get("operator_terms") and not company.get("parent_terms"):
                continue
            if not _match_row(concat, par_lower, company):
                continue

            name = company["canonical_name"]
            matches.append(name)

            stake = _extract_stake(own, company)
            if stake is not None:
                stakes[name] = stake

        return matches, stakes

    result = df.apply(process_row, axis=1)
    df["matched_companies"] = result.apply(lambda x: x[0])
    df["equity_stakes"] = result.apply(lambda x: x[1])

    matched_count = (df["matched_companies"].apply(len) > 0).sum()
    has_stake = (df["equity_stakes"].apply(len) > 0).sum()
    print(f"  Matched {matched_count:,} / {len(df):,} rows to at least one company "
          f"({has_stake:,} with equity stake data)")
    return df


def write_operator_index() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    sorted_ops = sorted(_operator_set, key=str.lower)
    (OUTPUT_DIR / "operator_index.json").write_text(
        json.dumps(sorted_ops, indent=2, ensure_ascii=False)
    )
    print(f"  operator_index.json: {len(sorted_ops):,} unique operator strings")
