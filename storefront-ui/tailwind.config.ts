import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        cream: {
          DEFAULT: "#F7F1E8",
          muted: "#EFE6D8",
          dark: "#E5DFD6",
        },
        ink: {
          DEFAULT: "#1A2332",
          soft: "#3A4658",
        },
        terracotta: {
          DEFAULT: "#C45C3E",
          light: "#D4785C",
        },
        gold: {
          DEFAULT: "#B08D57",
          dim: "#967544",
        },
        olive: "#5C6B4A",
        sage: "#8A9A90",
        indigo: "#1A2332",
        transit: "#C45C3E",
        muted: "#6E5F54",
        line: "rgba(26, 35, 50, 0.12)",
      },
      fontFamily: {
        serif: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      maxWidth: {
        site: "100%",
      },
      boxShadow: {
        card: "0 10px 28px rgba(26, 35, 50, 0.08)",
      },
    },
  },
  plugins: [],
};
export default config;
