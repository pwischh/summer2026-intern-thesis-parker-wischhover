import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Page / surface backgrounds
        surface: "oklch(98% 0.004 250)",
        card: "oklch(97% 0.005 250)",
        // Borders
        rim: "oklch(88% 0.006 250)",
        "rim-faint": "oklch(92% 0.006 250)",
        // Text
        ink: "oklch(22% 0.01 250)",
        "ink-mid": "oklch(45% 0.01 250)",
        "ink-muted": "oklch(52% 0.01 250)",
        "ink-ghost": "oklch(80% 0.01 250)",
        // Chips / active state
        pill: "oklch(30% 0.01 250)",
        // Energy types
        oil: "oklch(58% 0.16 45)",
        gas: "oklch(56% 0.11 250)",
        clean: "oklch(58% 0.13 150)",
        coal: "oklch(38% 0.02 60)",
        // OECD coloring
        oecd: "oklch(55% 0.14 250)",
        "non-oecd": "oklch(60% 0.16 45)",
        // Compare sides
        "side-a": "oklch(56% 0.11 250)",
        "side-b": "oklch(58% 0.16 45)",
        // AI callout
        "ai-bg": "oklch(96% 0.02 250)",
        "ai-rim": "oklch(90% 0.03 250)",
        "ai-ink": "oklch(48% 0.05 250)",
        // Error
        danger: "oklch(45% 0.14 30)",
      },
      fontFamily: {
        sans: ["-apple-system", "BlinkMacSystemFont", "Helvetica Neue", "Helvetica", "Arial", "sans-serif"],
        mono: ["ui-monospace", "SF Mono", "Menlo", "monospace"],
      },
      fontSize: {
        "2xs": ["9.5px", { lineHeight: "1.3" }],
        xs: ["10.5px", { lineHeight: "1.4" }],
        sm: ["11.5px", { lineHeight: "1.4" }],
        base: ["12.5px", { lineHeight: "1.5" }],
        md: ["13px", { lineHeight: "1.5" }],
        lg: ["15px", { lineHeight: "1.4" }],
        xl: ["16px", { lineHeight: "1.3" }],
        "2xl": ["19px", { lineHeight: "1.2" }],
        "3xl": ["20px", { lineHeight: "1.2" }],
      },
      borderRadius: {
        pill: "999px",
        modal: "16px",
        card: "9px",
        scatter: "10px",
        sm: "6px",
        DEFAULT: "8px",
      },
      boxShadow: {
        drawer: "-12px 0 32px oklch(20% 0.01 250 / 0.08)",
        "reopen-tab": "-6px 0 16px oklch(20% 0.01 250 / 0.08)",
        modal: "0 24px 64px oklch(20% 0.01 250 / 0.3)",
        dropdown: "0 8px 20px oklch(20% 0.01 250 / 0.12)",
        tooltip: "0 8px 24px oklch(20% 0.01 250 / 0.25)",
        "active-tab": "0 1px 3px oklch(20% 0.01 250 / 0.12)",
        compare: "0 2px 8px oklch(50% 0.1 300 / 0.35)",
      },
    },
  },
  plugins: [],
};

export default config;
