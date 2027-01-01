import type { Config } from "tailwindcss";
export default {
  darkMode: "selector",
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "var(--canvas)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        ink: "var(--ink)",
        muted: "var(--muted)",
        line: "var(--line)",
        brand: {
          50: "rgb(var(--brand-soft) / <alpha-value>)",
          100: "var(--brand-tint)",
          600: "var(--brand-focus)",
          700: "var(--brand-text)",
          800: "var(--brand-strong)",
        },
        action: { DEFAULT: "#245a39", hover: "#1c4930" },
      },
      boxShadow: { card: "0 3px 12px rgba(30, 45, 35, .035)" },
      fontFamily: { sans: ["Arial", "Apple SD Gothic Neo", "Malgun Gothic", "sans-serif"] }
    }
  },
  plugins: []
} satisfies Config;
