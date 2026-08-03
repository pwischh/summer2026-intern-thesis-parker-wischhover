"""
Analysis 2 — Clean energy return decomposition (factor regression)
Thesis claim: ICLN's returns were a rate bet, not a fundamentals bet.

Regresses monthly excess returns on:
  - MKT: SPY excess return (market factor)
  - dRate: change in 10-year Treasury yield (rate factor)
  - dBrent: % change in Brent crude (oil/commodity factor)

Run full-period and per-sub-period to show rate sensitivity was concentrated
in the 2020-2021 zero-rate window.
"""

import os
import requests
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import statsmodels.api as sm
import yfinance as yf
from dotenv import load_dotenv

load_dotenv()
FRED_KEY = os.environ["FRED_KEY"]
FRED_BASE = "https://api.stlouisfed.org/fred/series/observations"

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

FULL_PERIOD = ("2015-01-01", "2025-12-31")

SUB_PERIODS = {
    "Pre-COVID": ("2015-01-01", "2020-02-28"),
    "COVID crash\n& recovery": ("2020-03-01", "2020-12-31"),
    "Energy spike": ("2021-01-01", "2021-12-31"),
    "Russia/Ukraine\n& IRA": ("2022-01-01", "2022-12-31"),
    "Post-IRA\nnormalization": ("2023-01-01", "2025-12-31"),
}

COLORS_REGIME = {
    "Pre-COVID": "#4E79A7",
    "COVID crash\n& recovery": "#F28E2B",
    "Energy spike": "#E15759",
    "Russia/Ukraine\n& IRA": "#76B7B2",
    "Post-IRA\nnormalization": "#59A14F",
}

TARGET_COLOR = {"ICLN": "#1F77B4", "XLE": "#D62728"}


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_fred_monthly(series_id, start, end):
    params = {
        "series_id": series_id,
        "observation_start": start,
        "observation_end": end,
        "api_key": FRED_KEY,
        "file_type": "json",
        "frequency": "m",
        "aggregation_method": "avg",
    }
    r = requests.get(FRED_BASE, params=params)
    r.raise_for_status()
    obs = [o for o in r.json()["observations"] if o["value"] != "."]
    return pd.Series(
        {pd.Timestamp(o["date"]): float(o["value"]) for o in obs}
    )


def load_data():
    print("Loading ETF prices (monthly)...")
    raw = yf.download(["ICLN", "XLE", "SPY"], start=FULL_PERIOD[0],
                      end=FULL_PERIOD[1], auto_adjust=True, progress=False)["Close"]
    # Month-end prices
    prices_monthly = raw.resample("ME").last().dropna(how="all")

    print("Loading FRED: 10Y yield, 3M T-bill, Brent...")
    rate_10y = load_fred_monthly("DGS10", *FULL_PERIOD)
    rf_3m = load_fred_monthly("DGS3MO", *FULL_PERIOD)
    brent = load_fred_monthly("DCOILBRENTEU", *FULL_PERIOD)

    # Align to month-end
    def to_month_end(s):
        s = s.copy()
        s.index = s.index + pd.offsets.MonthEnd(0)
        return s.groupby(level=0).last()

    rate_10y = to_month_end(rate_10y)
    rf_3m = to_month_end(rf_3m)
    brent = to_month_end(brent)

    # Build factor DataFrame on shared index
    common_idx = prices_monthly.index.intersection(rate_10y.index).intersection(
        rf_3m.index).intersection(brent.index)
    prices_monthly = prices_monthly.reindex(common_idx)
    rate_10y = rate_10y.reindex(common_idx)
    rf_3m = rf_3m.reindex(common_idx)
    brent = brent.reindex(common_idx)

    # Monthly simple returns
    rets = prices_monthly.pct_change().dropna()

    # Monthly risk-free rate (annualized % → monthly decimal)
    rf_monthly = (rf_3m / 100 / 12).reindex(rets.index)

    # Factors
    d_rate10y = rate_10y.diff().reindex(rets.index)          # Δ10Y (pct pt)
    d_brent_pct = brent.pct_change().reindex(rets.index)     # % Δ Brent
    mkt = rets["SPY"] - rf_monthly                            # SPY excess return

    factors = pd.DataFrame({
        "MKT": mkt,
        "dRate": d_rate10y,
        "dBrent": d_brent_pct,
        "RF": rf_monthly,
    }).dropna()

    # Excess returns for ICLN, XLE, and SPY (SPY = market baseline)
    excess = pd.DataFrame({
        "ICLN": rets["ICLN"] - rf_monthly,
        "XLE": rets["XLE"] - rf_monthly,
        "SPY": rets["SPY"] - rf_monthly,
    }).reindex(factors.index).dropna()

    # Store raw rate and brent for scatter
    aux = pd.DataFrame({
        "rate_10y": rate_10y,
        "brent": brent,
    }).reindex(factors.index)

    return excess, factors, aux


# ---------------------------------------------------------------------------
# Regression
# ---------------------------------------------------------------------------

def run_ols(y, X_df):
    """OLS with constant. Returns result dict."""
    X = sm.add_constant(X_df)
    model = sm.OLS(y, X).fit()
    out = {
        "alpha": model.params.get("const", np.nan),
        "alpha_t": model.tvalues.get("const", np.nan),
        "beta_mkt": model.params.get("MKT", np.nan),
        "beta_mkt_t": model.tvalues.get("MKT", np.nan),
        "beta_rate": model.params.get("dRate", np.nan),
        "beta_rate_t": model.tvalues.get("dRate", np.nan),
        "beta_oil": model.params.get("dBrent", np.nan),
        "beta_oil_t": model.tvalues.get("dBrent", np.nan),
        "r2": model.rsquared,
        "r2_adj": model.rsquared_adj,
        "n": int(model.nobs),
    }
    return out


def run_full_period(excess, factors):
    results = {}
    for ticker in ["ICLN", "XLE"]:
        aligned = excess[ticker].align(factors[["MKT", "dRate", "dBrent"]], join="inner")
        results[ticker] = run_ols(aligned[0], aligned[1])
    # SPY: rate + oil only (no MKT self-regression)
    aligned = excess["SPY"].align(factors[["dRate", "dBrent"]], join="inner")
    results["SPY"] = run_ols(aligned[0], aligned[1])
    return results


def _run_one(y, f_slice):
    e_slice = y.reindex(f_slice.index).dropna()
    f_aligned = f_slice.reindex(e_slice.index).dropna()
    e_aligned = e_slice.reindex(f_aligned.index)
    null_result = {k: np.nan for k in
        ["alpha","alpha_t","beta_mkt","beta_mkt_t",
         "beta_rate","beta_rate_t","beta_oil","beta_oil_t","r2","r2_adj","n"]}
    if len(e_aligned) < 6:
        null_result["n"] = len(e_aligned)
        return null_result
    return run_ols(e_aligned, f_aligned)


def run_per_period(excess, factors):
    """Run regression for each sub-period and full period."""
    periods = list(SUB_PERIODS.items()) + [("Full\nperiod", FULL_PERIOD)]
    results = {}
    for label, (start, end) in periods:
        mask = (factors.index >= start) & (factors.index <= end)
        results[label] = {}
        for ticker in ["ICLN", "XLE"]:
            f_slice = factors.loc[mask, ["MKT", "dRate", "dBrent"]]
            results[label][ticker] = _run_one(excess[ticker], f_slice)
        # SPY: rate + oil only
        f_slice_no_mkt = factors.loc[mask, ["dRate", "dBrent"]]
        results[label]["SPY"] = _run_one(excess["SPY"], f_slice_no_mkt)
    return results


# ---------------------------------------------------------------------------
# Plots
# ---------------------------------------------------------------------------

def plot_full_period_loadings(full_results, output_path="analysis2_factor_loadings.png"):
    """Grouped bar chart of factor betas for ICLN vs XLE (full period)."""
    factors_display = ["beta_mkt", "beta_rate", "beta_oil"]
    factor_labels = ["Market (β_MKT)", "Rate sensitivity (β_ΔRate)", "Oil sensitivity (β_ΔBrent)"]

    fig, axes = plt.subplots(1, 3, figsize=(14, 5))
    fig.suptitle(
        "Factor Loadings: ICLN vs. XLE — Full Period 2015–2025\n"
        "Monthly excess returns on MKT, Δ10Y yield, Δ Brent",
        fontsize=12, fontweight="bold"
    )

    for ax, factor_key, factor_label in zip(axes, factors_display, factor_labels):
        vals = {t: full_results[t][factor_key] for t in ["ICLN", "XLE"]}
        t_stats = {t: full_results[t][f"{factor_key}_t"] for t in ["ICLN", "XLE"]}

        bars = ax.bar(
            ["ICLN\n(Clean Energy)", "XLE\n(Trad. Energy)"],
            [vals["ICLN"], vals["XLE"]],
            color=[TARGET_COLOR["ICLN"], TARGET_COLOR["XLE"]],
            alpha=0.85, width=0.5,
        )
        ax.axhline(0, color="black", linewidth=0.8)

        # Annotate with value and t-stat
        for bar, ticker in zip(bars, ["ICLN", "XLE"]):
            v = vals[ticker]
            t = t_stats[ticker]
            stars = "***" if abs(t) > 3.29 else "**" if abs(t) > 2.58 else "*" if abs(t) > 1.96 else ""
            ax.text(
                bar.get_x() + bar.get_width() / 2,
                v + (0.003 if v >= 0 else -0.006),
                f"{v:.3f}{stars}\n(t={t:.2f})",
                ha="center", va="bottom" if v >= 0 else "top",
                fontsize=8.5,
            )

        ax.set_title(factor_label, fontsize=10)
        ax.set_ylabel("Coefficient")
        yabs = max(abs(vals["ICLN"]), abs(vals["XLE"])) * 1.6
        ax.set_ylim(-yabs, yabs)

    # Add R² annotation
    fig.text(0.5, 0.01,
             f"R²: ICLN = {full_results['ICLN']['r2']:.3f}  |  XLE = {full_results['XLE']['r2']:.3f}  "
             f"|  n = {full_results['ICLN']['n']} monthly obs.  |  * p<0.05  ** p<0.01  *** p<0.001",
             ha="center", fontsize=9, color="#444444")

    plt.tight_layout(rect=[0, 0.06, 1, 1])
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    print(f"Saved: {output_path}")
    plt.show()


def plot_regime_rate_betas(period_results, output_path="analysis2_regime_rate_betas.png"):
    """Rate beta (β_ΔRate) per sub-period for ICLN, XLE, and SPY baseline."""
    period_keys = list(SUB_PERIODS.keys()) + ["Full\nperiod"]
    clean_labels = [k.replace("\n", " ") for k in period_keys]
    tickers = ["ICLN", "XLE", "SPY"]
    colors = [TARGET_COLOR["ICLN"], TARGET_COLOR["XLE"], "#7F7F7F"]
    labels = ["ICLN (Clean Energy)", "XLE (Trad. Energy)", "SPY (S&P 500 baseline)"]

    x = np.arange(len(period_keys))
    width = 0.26
    offsets = [-width, 0, width]

    fig, ax = plt.subplots(figsize=(14, 6))
    fig.suptitle(
        "Rate Sensitivity (β_ΔRate) by Regime — ICLN vs. XLE vs. S&P 500\n"
        "Negative = rises when rates fall (duration/rate bet); near-zero = not rate-driven\n"
        "SPY model: rate + oil only (no market factor)",
        fontsize=11, fontweight="bold"
    )

    for ticker, color, label, offset in zip(tickers, colors, labels, offsets):
        betas = [period_results[pk][ticker]["beta_rate"] for pk in period_keys]
        t_stats = [period_results[pk][ticker]["beta_rate_t"] for pk in period_keys]
        ns = [period_results[pk][ticker]["n"] for pk in period_keys]
        bars = ax.bar(x + offset, betas, width=width, color=color, alpha=0.8, label=label)

        for bar, v, t, n in zip(bars, betas, t_stats, ns):
            if np.isnan(v):
                continue
            stars = "***" if abs(t) > 3.29 else "**" if abs(t) > 2.58 else "*" if abs(t) > 1.96 else ""
            dy = 0.03 if v >= 0 else -0.03
            ax.text(bar.get_x() + bar.get_width() / 2, v + dy,
                    f"{v:.2f}{stars}", ha="center",
                    va="bottom" if v >= 0 else "top", fontsize=7, color=color)

    ax.axhline(0, color="black", linewidth=0.8)
    ax.set_xticks(x)
    ax.set_xticklabels(clean_labels, fontsize=9)
    ax.set_ylabel("β_ΔRate (coefficient on Δ10Y yield)")
    ax.legend(fontsize=9, loc="lower right")

    fig.text(0.5, 0.01,
             "* p<0.05  ** p<0.01  *** p<0.001",
             ha="center", fontsize=9, color="#444444")
    plt.tight_layout(rect=[0, 0.04, 1, 1])
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    print(f"Saved: {output_path}")
    plt.show()


def plot_scatter_rate_vs_returns(excess, factors, output_path="analysis2_rate_scatter.png"):
    """Scatter: ICLN monthly excess returns vs Δ10Y, colored by sub-period."""
    df = pd.DataFrame({
        "icln_excess": excess["ICLN"],
        "dRate": factors["dRate"],
    }).dropna()

    # Assign regime label
    def assign_regime(date):
        for label, (s, e) in SUB_PERIODS.items():
            if pd.Timestamp(s) <= date <= pd.Timestamp(e):
                return label
        return None

    df["regime"] = df.index.map(assign_regime)
    df = df.dropna(subset=["regime"])

    fig, ax = plt.subplots(figsize=(9, 6))
    for regime, color in COLORS_REGIME.items():
        mask = df["regime"] == regime
        ax.scatter(df.loc[mask, "dRate"], df.loc[mask, "icln_excess"] * 100,
                   color=color, label=regime.replace("\n", " "), alpha=0.75, s=40, zorder=3)

    # Full-period OLS line
    x_all = df["dRate"].values
    y_all = df["icln_excess"].values * 100
    X_fit = sm.add_constant(x_all)
    fit = sm.OLS(y_all, X_fit).fit()
    x_line = np.linspace(x_all.min(), x_all.max(), 100)
    ax.plot(x_line, fit.params[0] + fit.params[1] * x_line, color="black",
            linewidth=1.5, linestyle="--", zorder=4, label=f"OLS fit (full period, β={fit.params[1]:.2f})")

    ax.axhline(0, color="gray", linewidth=0.6, alpha=0.5)
    ax.axvline(0, color="gray", linewidth=0.6, alpha=0.5)
    ax.set_xlabel("Δ 10-Year Treasury yield (percentage points, monthly)", fontsize=10)
    ax.set_ylabel("ICLN monthly excess return (%)", fontsize=10)
    ax.set_title(
        "ICLN Excess Returns vs. Change in 10Y Treasury Yield\n"
        "Negative slope = clean energy was a rate/duration bet",
        fontsize=11, fontweight="bold"
    )
    ax.legend(fontsize=8.5, loc="upper right")
    plt.tight_layout()
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    print(f"Saved: {output_path}")
    plt.show()


def plot_all_betas_by_regime(period_results, output_path="analysis2_all_betas_by_regime.png"):
    """All three factor betas per regime for ICLN and XLE — side-by-side panels."""
    period_keys = list(SUB_PERIODS.keys()) + ["Full\nperiod"]
    clean_labels = [k.replace("\n", " ") for k in period_keys]
    factor_keys = ["beta_mkt", "beta_rate", "beta_oil"]
    factor_titles = ["β_MKT (market)", "β_ΔRate (rate sensitivity)", "β_ΔBrent (oil sensitivity)"]

    fig, axes = plt.subplots(2, 3, figsize=(16, 9), sharey="col")
    fig.suptitle("Factor Betas by Regime — ICLN (top) vs. XLE (bottom)", fontsize=13, fontweight="bold")

    for row, ticker in enumerate(["ICLN", "XLE"]):
        color = TARGET_COLOR[ticker]
        for col, (fk, ft) in enumerate(zip(factor_keys, factor_titles)):
            ax = axes[row][col]
            betas = [period_results[pk][ticker][fk] for pk in period_keys]
            t_stats = [period_results[pk][ticker][f"{fk}_t"] for pk in period_keys]
            ns = [period_results[pk][ticker]["n"] for pk in period_keys]

            x = np.arange(len(period_keys))
            ax.bar(x, betas, color=color, alpha=0.75, width=0.55)
            ax.axhline(0, color="black", linewidth=0.8)

            for i, (v, t, n) in enumerate(zip(betas, t_stats, ns)):
                if np.isnan(v):
                    continue
                stars = "***" if abs(t) > 3.29 else "**" if abs(t) > 2.58 else "*" if abs(t) > 1.96 else ""
                offset = max(abs(v) * 0.08, 0.03)
                ax.text(x[i], v + (offset if v >= 0 else -offset),
                        f"{v:.2f}{stars}", ha="center",
                        va="bottom" if v >= 0 else "top", fontsize=7)

            ax.set_xticks(x)
            ax.set_xticklabels(clean_labels, fontsize=7, rotation=20, ha="right")
            if row == 0:
                ax.set_title(ft, fontsize=10)
            if col == 0:
                ax.set_ylabel(f"{'ICLN' if ticker == 'ICLN' else 'XLE'} — coefficient", fontsize=9)

    fig.text(0.5, 0.01,
             "* p<0.05  ** p<0.01  *** p<0.001  |  Short windows (COVID: ~10 obs) have wide CIs",
             ha="center", fontsize=9, color="#555555")
    plt.tight_layout(rect=[0, 0.04, 1, 1])
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    print(f"Saved: {output_path}")
    plt.show()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

def print_factor_table(full_results):
    print("\n=== Full-Period Factor Regression (2015–2025) ===")
    print(f"  SPY model: rate + oil only (no MKT self-regression)")
    print(f"{'':20s} {'ICLN':>22s} {'XLE':>22s} {'SPY (baseline)':>22s}")
    print(f"{'':20s} {'coef':>10s} {'t-stat':>10s} {'coef':>10s} {'t-stat':>10s} {'coef':>10s} {'t-stat':>10s}")
    rows = [
        ("Alpha (monthly)",  "alpha",     "alpha_t"),
        ("β_MKT",            "beta_mkt",  "beta_mkt_t"),
        ("β_ΔRate (10Y)",    "beta_rate", "beta_rate_t"),
        ("β_ΔBrent (%chg)",  "beta_oil",  "beta_oil_t"),
    ]
    for label, key, t_key in rows:
        iv = full_results["ICLN"][key]
        it = full_results["ICLN"][t_key]
        xv = full_results["XLE"][key]
        xt = full_results["XLE"][t_key]
        sv = full_results["SPY"][key]
        st = full_results["SPY"][t_key]
        def fmt(v, t):
            if np.isnan(v): return f"{'—':>10s} {'':>10s}"
            return f"{v:>10.4f} {t:>10.2f}"
        print(f"{label:20s} {fmt(iv,it)} {fmt(xv,xt)} {fmt(sv,st)}")
    print(f"{'R²':20s} {full_results['ICLN']['r2']:>10.3f} {'':>10s} {full_results['XLE']['r2']:>10.3f} {'':>10s} {full_results['SPY']['r2']:>10.3f}")
    print(f"{'n (months)':20s} {full_results['ICLN']['n']:>10d} {'':>10s} {full_results['XLE']['n']:>10d} {'':>10s} {full_results['SPY']['n']:>10d}")


def print_regime_rate_betas(period_results):
    period_keys = list(SUB_PERIODS.keys()) + ["Full\nperiod"]
    print("\n=== β_ΔRate by Regime ===")
    print(f"{'Period':30s} {'ICLN β_rate':>12s} {'(t)':>7s} {'XLE β_rate':>12s} {'(t)':>7s} {'SPY β_rate':>12s} {'(t)':>7s} {'n':>5s}")
    for pk in period_keys:
        ir = period_results[pk]["ICLN"]
        xr = period_results[pk]["XLE"]
        sr = period_results[pk]["SPY"]
        label = pk.replace("\n", " ")
        print(f"{label:30s} {ir['beta_rate']:>12.3f} {ir['beta_rate_t']:>7.2f} "
              f"{xr['beta_rate']:>12.3f} {xr['beta_rate_t']:>7.2f} "
              f"{sr['beta_rate']:>12.3f} {sr['beta_rate_t']:>7.2f} {ir['n']:>5d}")


if __name__ == "__main__":
    excess, factors, aux = load_data()
    print(f"  Data window: {excess.index.min().strftime('%Y-%m')} – {excess.index.max().strftime('%Y-%m')}, "
          f"{len(excess)} monthly observations\n")

    print("Running full-period factor regressions...")
    full_results = run_full_period(excess, factors)
    print_factor_table(full_results)

    print("\nRunning per-regime factor regressions...")
    period_results = run_per_period(excess, factors)
    print_regime_rate_betas(period_results)

    print("\nGenerating charts...")
    plot_full_period_loadings(full_results)
    plot_regime_rate_betas(period_results)
    plot_scatter_rate_vs_returns(excess, factors)
    plot_all_betas_by_regime(period_results)

    print("\nDone.")