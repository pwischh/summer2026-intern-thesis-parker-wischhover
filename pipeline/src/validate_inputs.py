"""
validate_inputs.py

Guards against schema drift before the pipeline runs. Reads both Excel source
files and asserts expected sheet names and required column names are present.
Fails fast with a clear diff if the source schema has changed.

Inputs:  data/raw/Global-Oil-and-Gas-Extraction-Tracker-March-2026.xlsx
         data/raw/Global-Integrated-Power-March-2026-II.xlsx
Outputs: None (raises ValueError on schema mismatch)
"""

import pandas as pd
from pathlib import Path

RAW_DIR = Path(__file__).parents[2] / "data" / "raw"
GOGET_FILE = RAW_DIR / "Global-Oil-and-Gas-Extraction-Tracker-March-2026.xlsx"
POWER_FILE = RAW_DIR / "Global-Integrated-Power-March-2026-II.xlsx"

GOGET_SCHEMA = {
    "Field-level main data": [
        "Unit ID", "Fuel type", "Country/Area", "Status",
        "Operator", "Owner(s)", "Parent(s)", "Latitude", "Longitude",
    ],
    "Field-level reserves data": [
        "Unit ID", "Fuel description", "Reserves classification",
        "Quantity (converted)", "Units (converted)",
    ],
    "Field-level production data": [
        "Unit ID", "Fuel description", "Quantity (converted)",
        "Units (converted)", "Data Year",
    ],
}

POWER_SCHEMA = {
    "Power facilities": [
        "Type", "Country/area", "Capacity (MW)", "Status", "Start year",
        "Operator(s)", "Owner(s)", "Parent(s)", "Latitude", "Longitude",
    ]
}


def validate_inputs() -> None:
    errors: list[str] = []

    for file_path, schema, label in [
        (GOGET_FILE, GOGET_SCHEMA, "GOGET"),
        (POWER_FILE, POWER_SCHEMA, "Power Tracker"),
    ]:
        if not file_path.exists():
            errors.append(f"{label}: file not found at {file_path}")
            continue

        xl = pd.ExcelFile(file_path)
        for sheet, required_cols in schema.items():
            if sheet not in xl.sheet_names:
                errors.append(f"{label}: missing sheet '{sheet}'")
                continue
            df = pd.read_excel(xl, sheet_name=sheet, nrows=0)
            actual = set(df.columns)
            missing = [c for c in required_cols if c not in actual]
            if missing:
                errors.append(
                    f"{label} sheet '{sheet}' missing columns: {missing}"
                )

    if errors:
        raise ValueError(
            "Schema validation failed:\n" + "\n".join(f"  - {e}" for e in errors)
        )

    print("✓ Schema validation passed")
