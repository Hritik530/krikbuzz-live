/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "BlinkMacSystemFont", "Segoe UI", "Roboto", "Helvetica Neue", "Arial", "sans-serif"],
      },
      colors: {
        brand: {
          DEFAULT: "#009879",
          dark: "#007d63",
          darker: "#006652",
          light: "#e6f5f1",
          border: "#b7e4d8",
        },
        charcoal: {
          DEFAULT: "#303030",
          dark: "#242424",
          hover: "#3f3f3f",
          border: "#454545",
        },
        surface: {
          page: "#F2F5F5",
          card: "#FFFFFF",
          subtle: "#F7F8F9",
          hover: "#EDF1F1",
        },
        ink: {
          primary: "#171717",
          secondary: "#707070",
          muted: "#8C8C8C",
        },
        line: {
          DEFAULT: "#E5E7EB",
          strong: "#D1D5DB",
        },
      },
      boxShadow: {
        card: "0 1px 2px rgba(15, 23, 42, 0.05), 0 1px 3px rgba(15, 23, 42, 0.03)",
        "card-hover": "0 4px 12px rgba(15, 23, 42, 0.08), 0 1px 3px rgba(15, 23, 42, 0.04)",
      },
    },
  },
  plugins: [],
};
