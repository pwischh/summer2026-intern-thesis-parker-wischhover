"""
Analysis 1 — ETF total return comparison across sub-periods
Layer 1 core empirical test: did traditional energy outperform clean energy
across the 2015-2025 transition, and when did leadership flip?
"""

import os
import requests
import numpy as np
import pandas as pd
import matplotlib.pyplot as plt
import matplotlib.ticker as mticker
import matplotlib.patches as mpatches
import yfinance as yf
from dotenv import load_dotenv

load_dotenv()
FRED_KEY = os.environ["FRED_KEY"]
FRED_BASE = "https://api.stlouisfed.org/fred/series/observations"

# ---------------------------------------------------------------------------
# Config
# ---------------------------------------------------------------------------

TICKERS = ["XLE", "ICLN", "XOP", "SPY"]
COLORS = {"XLE": "#D62728", "ICLN": "#1F77B4", "XOP": "#FF7F0E", "SPY": "#7F7F7F"}
NAMES = {"XLE": "XLE (Trad. Energy)", "ICLN": "ICLN (Clean Energy)", "XOP": "XOP (E&P)", "SPY": "SPY (S&P 500)"}

SUB_PERIODS = {
    "Pre-COVID": ("2015-01-02", "2020-02-28"),
    "COVID crash\n& recovery": ("2020-03-01", "2020-12-31"),
    "Energy spike": ("2021-01-01", "2021-12-31"),
    "Russia/Ukraine\n& IRA": ("2022-01-01", "2022-12-31"),
    "Post-IRA\nnormalization": ("2023-01-01", "2025-12-31"),
}

# Clean label for table index
SUB_PERIOD_LABELS = {
    "Pre-COVID": "Pre-COVID",
    "COVID crash\n& recovery": "COVID crash & recovery",
    "Energy spike": "Energy spike",
    "Russia/Ukraine\n& IRA": "Russia/Ukraine & IRA",
    "Post-IRA\nnormalization": "Post-IRA normalization",
}

FULL_PERIOD = ("2015-01-02", "2025-12-31")


# ---------------------------------------------------------------------------
# Data loading
# ---------------------------------------------------------------------------

def load_prices():
    raw = yf.download(TICKERS, start=FULL_PERIOD[0], end=FULL_PERIOD[1],
                      auto_adjust=True, progress=False)["Close"]
    raw = raw.dropna(how="all")
    return raw


def load_rf_rate():
    """3-month T-bill rate from FRED (annualized %, daily)."""
    params = {
        "series_id": "DGS3MO",
        "observation_start": FULL_PERIOD[0],
        "observation_end": FULL_PERIOD[1],
        "api_key": FRED_KEY,
        "file_type": "json",
        "frequency": "d",
    }
    r = requests.get(FRED_BASE, params=params)
    r.raise_for_status()
    obs = [o for o in r.json()["observations"] if o["value"] != "."]
    rf = pd.Series(
        {pd.Timestamp(o["date"]): float(o["value"]) / 100 for o in obs},
        name="rf_annual",
    )
    return rf


def load_brent_daily():
    """Daily Brent crude from FRED."""
    params = {
        "series_id": "DCOILBRENTEU",
        "observation_start": FULL_PERIOD[0],
        "observation_end": FULL_PERIOD[1],
        "api_key": FRED_KEY,
        "file_type": "json",
        "frequency": "d",
    }
    r = requests.get(FRED_BASE, params=params)
    r.raise_for_status()
    obs = [o for o in r.json()["observations"] if o["value"] != "."]
    brent = pd.Series(
        {pd.Timestamp(o["date"]): float(o["value"]) for o in obs},
        name="brent",
    )
    return brent


# ---------------------------------------------------------------------------
# Metric computation
# ---------------------------------------------------------------------------

def compute_max_drawdown(price_series):
    roll_max = price_series.cummax()
    drawdown = (price_series - roll_max) / roll_max
    return drawdown.min()


def period_metrics(prices, rf_daily, start, end):
    """Compute return/vol/Sharpe/drawdown for a slice."""
    p = prices.loc[start:end].dropna()
    if len(p) < 5:
        return {t: {k: np.nan for k in ["cum_return", "ann_return", "ann_vol", "sharpe", "max_dd"]}
                for t in TICKERS}

    log_ret = np.log(p / p.shift(1)).dropna()
    rf_slice = rf_daily.reindex(log_ret.index, method="ffill").bfill()
    n_days = len(log_ret)
    results = {}
    for t in TICKERS:
        if t not in p.columns:
            results[t] = {k: np.nan for k in ["cum_return", "ann_return", "ann_vol", "sharpe", "max_dd"]}
            continue
        ticker_ret = log_ret[t].dropna()
        n = len(ticker_ret)
        if n < 5:
            results[t] = {k: np.nan for k in ["cum_return", "ann_return", "ann_vol", "sharpe", "max_dd"]}
            continue

        cum_return = p[t].iloc[-1] / p[t].iloc[0] - 1
        ann_return = (1 + cum_return) ** (252 / n) - 1
        ann_vol = ticker_ret.std() * np.sqrt(252)
        mean_rf_ann = rf_slice.reindex(ticker_ret.index, method="ffill").mean()
        sharpe = (ann_return - mean_rf_ann) / ann_vol if ann_vol > 0 else np.nan
        max_dd = compute_max_drawdown(p[t].dropna())
        results[t] = {
            "cum_return": cum_return,
            "ann_return": ann_return,
            "ann_vol": ann_vol,
            "sharpe": sharpe,
            "max_dd": max_dd,
        }
    return results


def build_metrics_table(prices, rf_daily):
    all_periods = list(SUB_PERIODS.items()) + [("Full period\n(2015–2025)", FULL_PERIOD)]
    rows = []
    for period_label, (start, end) in all_periods:
        m = period_metrics(prices, rf_daily, start, end)
        for ticker in TICKERS:
            row = {"period": period_label, "ticker": ticker}
            row.update(m[ticker])
            rows.append(row)
    df = pd.DataFrame(rows)
    return df


# ---------------------------------------------------------------------------
# Plots
# ---------------------------------------------------------------------------

def plot_cumulative_returns(prices, output_path="analysis1_cumulative_returns.png"):
    start = FULL_PERIOD[0]
    p = prices.loc[start:].dropna(how="all")
    indexed = p / p.iloc[0] * 100

    fig, ax = plt.subplots(figsize=(12, 6))

    for t in TICKERS:
        ax.plot(indexed.index, indexed[t], color=COLORS[t], linewidth=2, label=NAMES[t])

    # Sub-period boundary lines
    period_starts = [pd.Timestamp(v[0]) for v in SUB_PERIODS.values()]
    for ts in period_starts[1:]:  # skip first (= chart start)
        ax.axvline(ts, color="gray", linestyle="--", linewidth=0.8, alpha=0.6)

    # Sub-period shading bands
    period_list = list(SUB_PERIODS.items())
    band_colors = ["#f0f0f0", "#ffffff"] * 3
    for i, (label, (s, e)) in enumerate(period_list):
        ax.axvspan(pd.Timestamp(s), pd.Timestamp(e), color=band_colors[i], alpha=0.4, zorder=0)
        mid = pd.Timestamp(s) + (pd.Timestamp(e) - pd.Timestamp(s)) / 2
        ax.text(mid, indexed.max().max() * 1.01, label.replace("\n", " "),
                ha="center", va="bottom", fontsize=7.5, color="#555555")

    ax.set_title("Cumulative Total Return: XLE vs. ICLN vs. XOP vs. SPY (Jan 2015 = 100)", fontsize=13)
    ax.set_ylabel("Indexed return (Jan 2015 = 100)")
    ax.set_xlabel("")
    ax.legend(loc="upper left", fontsize=9)
    ax.yaxis.set_major_formatter(mticker.FuncFormatter(lambda x, _: f"{x:.0f}"))
    plt.tight_layout()
    plt.savefig(output_path, dpi=150)
    print(f"Saved: {output_path}")
    plt.show()


def plot_relative_strength(prices, brent_daily, output_path="analysis1_relative_strength.png"):
    """XLE/ICLN ratio with Brent overlay and sub-period annotations."""
    p = prices.dropna(subset=["XLE", "ICLN"], how="any")
    rel_strength = p["XLE"] / p["ICLN"]
    # Forward-fill Brent to align with trading days
    brent_aligned = brent_daily.reindex(rel_strength.index, method="ffill")

    fig, ax1 = plt.subplots(figsize=(12, 6))
    ax2 = ax1.twinx()

    ax1.plot(rel_strength.index, rel_strength, color="#D62728", linewidth=2, label="XLE/ICLN ratio", zorder=3)
    ax2.plot(brent_aligned.index, brent_aligned, color="#AAAAAA", linewidth=1.2,
             alpha=0.7, label="Brent crude ($/bbl)", zorder=2)

    period_list = list(SUB_PERIODS.items())
    band_colors = ["#f7f2e8", "#ffffff"] * 3
    for i, (label, (s, e)) in enumerate(period_list):
        ax1.axvspan(pd.Timestamp(s), pd.Timestamp(e), color=band_colors[i], alpha=0.5, zorder=0)
        ts_start = pd.Timestamp(s)
        if i > 0:
            ax1.axvline(ts_start, color="#888888", linestyle="--", linewidth=0.8, alpha=0.7, zorder=1)
        mid = pd.Timestamp(s) + (pd.Timestamp(e) - pd.Timestamp(s)) / 2
        ax1.text(mid, rel_strength.max() * 1.015, label.replace("\n", " "),
                 ha="center", va="bottom", fontsize=7.5, color="#555555", zorder=4)

    ax1.axhline(rel_strength.iloc[0], color="#D62728", linestyle=":", linewidth=0.8, alpha=0.5)
    ax1.text(rel_strength.index[0], rel_strength.iloc[0] * 1.01, "Jan 2015 baseline",
             fontsize=8, color="#D62728", alpha=0.7)

    ax1.set_ylabel("XLE / ICLN ratio  (rising = traditional energy leads)", color="#D62728")
    ax2.set_ylabel("Brent crude ($/bbl)", color="#666666")
    ax1.tick_params(axis="y", labelcolor="#D62728")
    ax2.tick_params(axis="y", labelcolor="#666666")

    lines1, labels1 = ax1.get_legend_handles_labels()
    lines2, labels2 = ax2.get_legend_handles_labels()
    ax1.legend(lines1 + lines2, labels1 + labels2, loc="upper left", fontsize=9)

    ax1.set_title("XLE/ICLN Relative Strength with Brent Overlay (2015–2025)\n"
                  "Rising line = traditional energy outperforming clean energy", fontsize=12)
    plt.tight_layout()
    plt.savefig(output_path, dpi=150)
    print(f"Saved: {output_path}")
    plt.show()


def plot_metrics_heatmap(metrics_df, output_path="analysis1_metrics_matrix.png"):
    """Four-panel heatmap: one panel per metric across tickers × sub-periods."""
    metric_config = [
        ("ann_return", "Annualized Return", lambda v: f"{v:.0%}"),
        ("sharpe", "Sharpe Ratio", lambda v: f"{v:.2f}"),
        ("ann_vol", "Annualized Volatility", lambda v: f"{v:.0%}"),
        ("max_dd", "Max Drawdown", lambda v: f"{v:.0%}"),
    ]

    period_order = list(SUB_PERIODS.keys()) + ["Full period\n(2015–2025)"]
    period_labels_clean = [p.replace("\n", " ") for p in period_order]

    fig, axes = plt.subplots(2, 2, figsize=(16, 10))
    axes = axes.flatten()

    for ax, (metric, title, fmt_fn) in zip(axes, metric_config):
        pivot = metrics_df.pivot_table(index="ticker", columns="period", values=metric)
        pivot = pivot.reindex(columns=period_order).reindex(TICKERS)
        pivot.columns = period_labels_clean

        # Color scheme: diverging on return/Sharpe, sequential on vol/drawdown
        if metric in ("ann_return", "sharpe"):
            vmax = pivot.abs().max().max()
            vmin = -vmax
            cmap = "RdYlGn"
        else:
            vmin = pivot.min().min()
            vmax = pivot.max().max()
            cmap = "YlOrRd"

        im = ax.imshow(pivot.values.astype(float), cmap=cmap, vmin=vmin, vmax=vmax, aspect="auto")
        ax.set_xticks(range(len(pivot.columns)))
        ax.set_xticklabels(pivot.columns, fontsize=8, rotation=20, ha="right")
        ax.set_yticks(range(len(pivot.index)))
        ax.set_yticklabels([NAMES[t] for t in pivot.index], fontsize=8)
        ax.set_title(title, fontsize=11, fontweight="bold")

        for r in range(pivot.shape[0]):
            for c in range(pivot.shape[1]):
                val = pivot.values[r, c]
                if not np.isnan(val):
                    ax.text(c, r, fmt_fn(val), ha="center", va="center", fontsize=8,
                            color="black")

    fig.suptitle("Analysis 1 — ETF Performance Matrix by Sub-Period", fontsize=14, fontweight="bold", y=1.01)
    plt.tight_layout()
    plt.savefig(output_path, dpi=150, bbox_inches="tight")
    print(f"Saved: {output_path}")
    plt.show()


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------

if __name__ == "__main__":
    print("Loading ETF prices...")
    prices = load_prices()
    print(f"  {prices.index.min().date()} – {prices.index.max().date()}, {len(prices)} trading days")
    print(f"  Tickers: {list(prices.columns)}")

    print("\nLoading risk-free rate (FRED DGS3MO)...")
    rf_daily = load_rf_rate()
    print(f"  {rf_daily.index.min().date()} – {rf_daily.index.max().date()}")

    print("\nLoading Brent crude (FRED DCOILBRENTEU)...")
    brent_daily = load_brent_daily()
    print(f"  {brent_daily.index.min().date()} – {brent_daily.index.max().date()}")

    print("\nComputing metrics...")
    metrics_df = build_metrics_table(prices, rf_daily)

    # Print summary table
    summary = metrics_df.pivot_table(
        index="period", columns="ticker",
        values=["cum_return", "ann_return", "sharpe", "max_dd"]
    ).round(3)
    period_order = list(SUB_PERIODS.keys()) + ["Full period\n(2015–2025)"]
    print("\n=== Cumulative Return by sub-period ===")
    cum_ret = metrics_df.pivot_table(index="ticker", columns="period", values="cum_return")[period_order]
    cum_ret.columns = [c.replace("\n", " ") for c in cum_ret.columns]
    print(cum_ret.map(lambda x: f"{x:.1%}" if not np.isnan(x) else "n/a").to_string())

    print("\n=== Sharpe Ratio by sub-period ===")
    sharpe = metrics_df.pivot_table(index="ticker", columns="period", values="sharpe")[period_order]
    sharpe.columns = [c.replace("\n", " ") for c in sharpe.columns]
    print(sharpe.map(lambda x: f"{x:.2f}" if not np.isnan(x) else "n/a").to_string())

    print("\nGenerating charts...")
    plot_cumulative_returns(prices)
    plot_relative_strength(prices, brent_daily)
    plot_metrics_heatmap(metrics_df)

    print("\nDone.")
