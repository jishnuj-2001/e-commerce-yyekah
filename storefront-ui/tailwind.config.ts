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
        // Black / white storefront. Legacy cream/terracotta/sage map to grayscale.
        cream: {
          DEFAULT: "#FFFFFF",
          muted: "#F5F5F5",
          dark: "#E5E5E5",
        },
        paper: {
          DEFAULT: "#FFFFFF",
          muted: "#F5F5F5",
          deep: "#E5E5E5",
        },
        ink: {
          DEFAULT: "#0A0A0A",
          soft: "#2A2A2A",
        },
        terracotta: {
          DEFAULT: "#0A0A0A",
          light: "#525252",
        },
        sage: {
          DEFAULT: "#737373",
          deep: "#0A0A0A",
          muted: "#A3A3A3",
        },
        gold: {
          DEFAULT: "#525252",
          dim: "#404040",
        },
        olive: "#404040",
        indigo: "#0A0A0A",
        transit: "#525252",
        muted: "#737373",
        line: "rgba(0, 0, 0, 0.12)",
      },
      fontFamily: {
        serif: ["var(--font-display)", "Georgia", "serif"],
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
      },
      maxWidth: {
        site: "100%",
      },
      boxShadow: {
        card: "0 10px 28px rgba(0, 0, 0, 0.08)",
      },
    },
  },
  plugins: [],
};
export default config;
