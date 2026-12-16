import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: "#FAF9F5",
        paper: "#FFFFFF",
        ink: "#191919",
        muted: "#6B6B66",
        line: "#E7E4DA",
        chwix: {
          DEFAULT: "#F2C200",
          soft: "#FDF3C7",
          deep: "#C79A00",
        },
        night: {
          bg: "#121211",
          panel: "#1A1A18",
          line: "#2C2C28",
          ink: "#F4F2EC",
          muted: "#9A978E",
        },
      },
      fontFamily: {
        sans: [
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "Segoe UI",
          "Tahoma",
          "Arial",
          "sans-serif",
        ],
        display: ["Georgia", "Iowan Old Style", "Times New Roman", "serif"],
        mono: ["ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: {
        xl2: "18px",
      },
      boxShadow: {
        soft: "0 1px 2px rgba(25,25,25,0.04), 0 8px 24px -18px rgba(25,25,25,0.25)",
      },
      keyframes: {
        rise: {
          "0%": { opacity: "0", transform: "translateY(6px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
        pulseDot: {
          "0%, 100%": { opacity: "0.35" },
          "50%": { opacity: "1" },
        },
      },
      animation: {
        rise: "rise 220ms ease-out both",
        pulseDot: "pulseDot 1.2s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};

export default config;
