"""
compute_financial_stats.py

Fetches monthly stock prices for all ticker-bearing companies in
company_aliases.yaml + SPY and macro data from FRED, then computes
per-company financial metrics for the company side panel and scatter plot.

Requires network access and a FRED_KEY environment variable. Called by
run_pipeline.py only when --with-financials is passed, or standalone:

  FRED_KEY=<key> python pipeline/src/compute_financial_stats.py [--companies NAME ...]

With --companies, only the named companies are recomputed and the results
are merged into the existing financial_stats.json (other companies kept).

Per-company outputs
-------------------
  sharpe_ratio      : annualized excess return / annualized vol (full period)
  factor_betas      : OLS of monthly excess return ~ MKT + dRate + dBrent
                      same 3-factor model as proto/analysis2 so betas are
                      directly comparable to the ETF-level results
  brent_sensitivity : univariate OLS of excess return ~ dBrent only
                      cleaner beta/r2/p_value for the oil-sensitivity axis

  monthly_series    : one record per month with all raw variables + regime
                      label — powers the scatter plot in the company side panel

Output
------
  data/cleaned/financial_stats.json
"""

import json
import os
import duckdb
import numpy as np
import pandas as pd
import requests
import statsmodels.api as sm
import yaml
import yfinance as yf
from pathlib import Path
from typing import Any

OUTPUT_DIR = Path(__file__).parents[2] / "data" / "cleaned"
CONFIG_DIR = Path(__file__).parents[1] / "config"
FRED_BASE = "https://api.stlouisfed.org/fred/series/observations"
FULL_PERIOD = ("2015-01-01", "2025-12-31")

# Below this, a company's GOGET-attributed oil reserves are negligible (rounding
# noise from equity stakes in nominally "oil and gas" fields, e.g. LNG projects
# with trace condensate) rather than a real oil business — e.g. Origin Energy
# (0.1 mmboe) and Osaka Gas (16.2 mmboe) vs. every genuine oil producer in this
# dataset clearing 200+. Brent sensitivity isn't a meaningful metric below this,
# since there's no real crude-linked cash flow for the regression to detect.
OIL_RESERVES_FLOOR_MMBOE = 50.0


def _oil_reserves_by_company() -> dict[str, float]:
    """Gross (not equity-weighted) oil reserves per company — used only as an
    eligibility gate, so stake-weighting precision doesn't matter here."""
    con = duckdb.connect()
    df = con.execute(
        f"SELECT matched_companies, quantity_mmboe FROM '{OUTPUT_DIR}/goget_fields.parquet' "
        f"WHERE energy_type = 'oil' AND quantity_mmboe IS NOT NULL"
    ).df()
    totals: dict[str, float] = {}
    for _, row in df.iterrows():
        for co in row["matched_companies"]:
            totals[co] = totals.get(co, 0.0) + row["quantity_mmboe"]
    return totals


def _load_company_tickers() -> dict[str, dict[str, str]]:
    """
    Canonical name → {"ticker": display symbol, "yf": yfinance symbol} for
    every listed company in company_aliases.yaml. yf_ticker overrides the
    display ticker for downloads (foreign listings need an exchange suffix).
    """
    cfg = yaml.safe_load((CONFIG_DIR / "company_aliases.yaml").read_text())
    return {
        c["canonical_name"]: {
            "ticker": c["ticker"],
            "yf": c.get("yf_ticker") or c["ticker"],
        }
        for c in cfg["companies"]
        if c.get("ticker")
    }

SUB_PERIODS: dict[str, tuple[str, str]] = {
    "Pre-COVID": ("2015-01-01", "2020-02-28"),
    "COVID crash & recovery": ("2020-03-01", "2020-12-31"),
    "Energy spike": ("2021-01-01", "2021-12-31"),
    "Russia/Ukraine & IRA": ("2022-01-01", "2022-12-31"),
    "Post-IRA normalization": ("2023-01-01", "2025-12-31"),
}


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def _load_fred_monthly(series_id: str, fred_key: str) -> pd.Series:
    params = {
        "series_id": series_id,
        "observation_start": FULL_PERIOD[0],
        "observation_end": FULL_PERIOD[1],
        "api_key": fred_key,
        "file_type": "json",
        "frequency": "m",
        "aggregation_method": "avg",
    }
    r = requests.get(FRED_BASE, params=params, timeout=30)
    r.raise_for_status()
    obs = [o for o in r.json()["observations"] if o["value"] != "."]
    return pd.Series(
        {pd.Timestamp(o["date"]): float(o["value"]) for o in obs}
    )


def _to_month_end(s: pd.Series) -> pd.Series:
    s = s.copy()
    s.index = s.index + pd.offsets.MonthEnd(0)
    return s.groupby(level=0).last()


def _load_data(
    fred_key: str, company_tickers: dict[str, str]
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    """
    Returns (prices_monthly, factors, excess) aligned to a common monthly index.

    prices_monthly : Close prices for all company tickers + SPY
    factors        : MKT, dRate, dBrent, RF columns
    excess         : monthly excess returns per company ticker (NaN where a
                     ticker has no data that month — dropped per company later)
    """
    all_tickers = list(company_tickers.values()) + ["SPY"]
    print(f"  Fetching prices for {all_tickers}...")
    raw = yf.download(
        all_tickers,
        start=FULL_PERIOD[0],
        end=FULL_PERIOD[1],
        auto_adjust=True,
        progress=False,
    )["Close"]
    prices_monthly = raw.resample("ME").last().dropna(how="all")

    print("  Fetching FRED: 3M T-bill, 10Y yield, Brent crude...")
    rf_3m   = _to_month_end(_load_fred_monthly("DGS3MO", fred_key))
    rate_10y = _to_month_end(_load_fred_monthly("DGS10", fred_key))
    brent    = _to_month_end(_load_fred_monthly("DCOILBRENTEU", fred_key))

    common_idx = (
        prices_monthly.index
        .intersection(rf_3m.index)
        .intersection(rate_10y.index)
        .intersection(brent.index)
    )
    prices_monthly = prices_monthly.reindex(common_idx)
    rf_3m    = rf_3m.reindex(common_idx)
    rate_10y = rate_10y.reindex(common_idx)
    brent    = brent.reindex(common_idx)

    # Monthly returns and risk-free rate. Only the leading all-NaN pct_change
    # row is dropped — a full dropna() would empty the frame whenever any one
    # ticker is missing data (e.g. a failed yfinance download).
    rets = prices_monthly.pct_change().iloc[1:]
    rf_monthly = (rf_3m / 100 / 12).reindex(rets.index)

    factors = pd.DataFrame({
        "MKT":    rets["SPY"] - rf_monthly,
        "dRate":  rate_10y.diff().reindex(rets.index),
        "dBrent": brent.pct_change().reindex(rets.index),
        "RF":     rf_monthly,
    }).dropna()

    # No cross-company dropna: foreign-listed tickers (Oslo, Tokyo, London)
    # have different calendars/history; each company drops its own NaNs later.
    excess = pd.DataFrame({
        ticker: rets[ticker] - factors["RF"]
        for ticker in company_tickers.values()
        if ticker in rets.columns
    }).reindex(factors.index)

    return prices_monthly, factors, excess


# ---------------------------------------------------------------------------
# Regression helpers
# ---------------------------------------------------------------------------

def _run_factor_ols(
    y: pd.Series, factors: pd.DataFrame
) -> dict[str, Any]:
    aligned_y = y.reindex(factors.index).dropna()
    aligned_X = factors[["MKT", "dRate", "dBrent"]].reindex(aligned_y.index).dropna()
    aligned_y = aligned_y.reindex(aligned_X.index)

    if len(aligned_y) < 12:
        null: dict[str, Any] = {k: None for k in [
            "alpha", "alpha_t", "beta_mkt", "beta_mkt_t",
            "beta_rate", "beta_rate_t", "beta_oil", "beta_oil_t", "r2",
        ]}
        null["n"] = len(aligned_y)
        return null

    model = sm.OLS(aligned_y, sm.add_constant(aligned_X)).fit()
    return {
        "alpha":       round(float(model.params.get("const", np.nan)), 6),
        "alpha_t":     round(float(model.tvalues.get("const", np.nan)), 3),
        "beta_mkt":    round(float(model.params.get("MKT", np.nan)), 4),
        "beta_mkt_t":  round(float(model.tvalues.get("MKT", np.nan)), 3),
        "beta_rate":   round(float(model.params.get("dRate", np.nan)), 4),
        "beta_rate_t": round(float(model.tvalues.get("dRate", np.nan)), 3),
        "beta_oil":    round(float(model.params.get("dBrent", np.nan)), 4),
        "beta_oil_t":  round(float(model.tvalues.get("dBrent", np.nan)), 3),
        "r2":          round(float(model.rsquared), 4),
        "n":           int(model.nobs),
    }


def _run_brent_ols(
    y: pd.Series, d_brent: pd.Series
) -> dict[str, Any]:
    """Univariate regression: excess_return ~ dBrent."""
    aligned_y = y.reindex(d_brent.index).dropna()
    aligned_X = d_brent.reindex(aligned_y.index).dropna()
    aligned_y = aligned_y.reindex(aligned_X.index)

    if len(aligned_y) < 12:
        return {"beta": None, "r2": None, "p_value": None}

    model = sm.OLS(aligned_y, sm.add_constant(aligned_X.rename("dBrent"))).fit()
    return {
        "beta":    round(float(model.params.get("dBrent", np.nan)), 4),
        "r2":      round(float(model.rsquared), 4),
        "p_value": round(float(model.pvalues.get("dBrent", np.nan)), 4),
    }


def _compute_sharpe(excess_returns: pd.Series) -> float | None:
    if len(excess_returns) < 12:
        return None
    ann_return = float((1 + excess_returns.mean()) ** 12 - 1)
    ann_vol = float(excess_returns.std() * np.sqrt(12))
    return round(ann_return / ann_vol, 4) if ann_vol > 0 else None


# ---------------------------------------------------------------------------
# Regime label
# ---------------------------------------------------------------------------

def _assign_regime(date: pd.Timestamp) -> str:
    for label, (start, end) in SUB_PERIODS.items():
        if pd.Timestamp(start) <= date <= pd.Timestamp(end):
            return label
    return "other"


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def compute_financial_stats(fred_key: str, companies: list[str] | None = None) -> dict:
    """
    companies=None  → compute all listed companies, overwrite financial_stats.json
    companies=[...] → compute only those canonical names, merge into existing JSON
    """
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    company_info = _load_company_tickers()
    if companies is not None:
        unknown = [c for c in companies if c not in company_info]
        if unknown:
            print(f"  WARNING: not in company_aliases.yaml (or no ticker): {unknown}")
        company_info = {c: t for c, t in company_info.items() if c in companies}
        if not company_info:
            print("  Nothing to compute.")
            return {}

    yf_tickers = {name: info["yf"] for name, info in company_info.items()}
    prices_monthly, factors, excess = _load_data(fred_key, yf_tickers)
    print(f"  Data window: {factors.index.min().strftime('%Y-%m')} – "
          f"{factors.index.max().strftime('%Y-%m')}, {len(factors)} monthly obs")

    oil_reserves = _oil_reserves_by_company()
    result: dict = {}

    for canonical_name, info in company_info.items():
        ticker = info["yf"]
        if ticker not in excess.columns:
            print(f"  WARNING: {ticker} not in price data, skipping {canonical_name}")
            continue

        y = excess[ticker].dropna()
        if len(y) < 12:
            print(f"  WARNING: {ticker} has only {len(y)} monthly obs (<12), "
                  f"skipping {canonical_name}")
            continue

        sharpe = _compute_sharpe(y)
        factor_betas = _run_factor_ols(y, factors)
        has_oil = oil_reserves.get(canonical_name, 0.0) >= OIL_RESERVES_FLOOR_MMBOE
        brent_sensitivity = _run_brent_ols(y, factors["dBrent"]) if has_oil else None

        # Monthly time series for scatter — one record per month
        monthly_series = []
        for date in factors.index:
            stock_val = excess[ticker].get(date)
            if stock_val is None or (isinstance(stock_val, float) and np.isnan(stock_val)):
                continue
            monthly_series.append({
                "date":                 date.strftime("%Y-%m-%d"),
                "stock_excess_return":  round(float(stock_val), 6),
                "brent_pct_change":     round(float(factors.loc[date, "dBrent"]), 6),
                "d_rate_10y":           round(float(factors.loc[date, "dRate"]), 6),
                "mkt_excess_return":    round(float(factors.loc[date, "MKT"]), 6),
                "regime":               _assign_regime(date),
            })

        result[canonical_name] = {
            "ticker":             info["ticker"],   # display symbol, not the yfinance one
            "sharpe_ratio":       sharpe,
            "factor_betas":       factor_betas,
            "brent_sensitivity":  brent_sensitivity,
            "monthly_series":     monthly_series,
        }
        beta_display = brent_sensitivity.get("beta") if brent_sensitivity else "n/a (no oil exposure)"
        print(f"  {canonical_name} ({ticker}): Sharpe={sharpe}, "
              f"β_oil={beta_display}, n={len(monthly_series)} months")

    out_path = OUTPUT_DIR / "financial_stats.json"
    if companies is not None and out_path.exists():
        merged = json.loads(out_path.read_text())
        merged.update(result)
        result = merged

    out_path.write_text(json.dumps(result, indent=2, ensure_ascii=False))
    print(f"  financial_stats.json: {len(result)} companies")
    return result


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--companies", nargs="*", default=None,
                        help="Canonical names to (re)compute; default = all with tickers. "
                             "Partial runs merge into existing financial_stats.json.")
    args = parser.parse_args()

    key = os.environ.get("FRED_KEY")
    if not key:
        raise SystemExit("FRED_KEY environment variable is required")
    compute_financial_stats(key, companies=args.companies)
