import type { Config } from "tailwindcss";

export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#152334",
        brand: { DEFAULT: "#7057e8", dark: "#5f45d1", pale: "#f0edff" },
        mint: "#dff7eb",
      },
      boxShadow: {
        soft: "0 18px 50px rgba(26, 36, 59, 0.08)",
      },
    },
  },
  plugins: [],
} satisfies Config;
