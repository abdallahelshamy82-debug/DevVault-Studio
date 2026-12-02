import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-ibm-plex-arabic)", "system-ui", "sans-serif"],
        mono: ["var(--font-jetbrains-mono)", "ui-monospace", "monospace"],
      },
      colors: {
        canvas: {
          DEFAULT: "var(--bg-canvas)",
          elevated: "var(--bg-elevated)",
          subtle: "var(--bg-subtle)",
        },
        stroke: {
          DEFAULT: "var(--border-default)",
          strong: "var(--border-strong)",
        },
        ink: {
          DEFAULT: "var(--text-primary)",
          secondary: "var(--text-secondary)",
          muted: "var(--text-muted)",
        },
        vault: {
          indigo: "#6366F1",
          violet: "#8B5CF6",
          amber: "#F59E0B",
          emerald: "#10B981",
          rose: "#F43F5E",
        },
      },
      boxShadow: {
        panel: "0 1px 2px rgba(0, 0, 0, 0.08), 0 10px 28px -14px rgba(0, 0, 0, 0.32)",
        glowIndigo: "0 0 24px -6px rgba(99, 102, 241, 0.42)",
        glowViolet: "0 0 24px -6px rgba(139, 92, 246, 0.38)",
        glowAmber: "0 0 22px -6px rgba(245, 158, 11, 0.35)",
      },
      animation: {
        "scan-line": "scanLine 2.1s ease-in-out infinite",
      },
      keyframes: {
        scanLine: {
          "0%, 100%": { transform: "translateX(-100%)" },
          "50%": { transform: "translateX(200%)" },
        },
      },
    },
  },
  plugins: [],
};

export default config;
