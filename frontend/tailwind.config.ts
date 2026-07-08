import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: "class",
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        canvas: { DEFAULT: "#0B0D10", light: "#FAFAF9" },
      },
    },
  },
  plugins: [],
};
export default config;
