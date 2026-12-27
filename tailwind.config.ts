import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        canvas: "#f7f8f5",
        ink: "#202720",
        muted: "#687168",
        line: "#e5e9e2",
        brand: { 50: "#edf5ee", 100: "#dbece0", 600: "#2d6f46", 700: "#245a39", 800: "#1c4930" }
      },
      boxShadow: { card: "0 3px 12px rgba(30, 45, 35, .035)" },
      fontFamily: { sans: ["Arial", "Apple SD Gothic Neo", "Malgun Gothic", "sans-serif"] }
    }
  },
  plugins: []
} satisfies Config;
