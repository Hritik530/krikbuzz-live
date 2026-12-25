/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        pitch: {
          950: "#070d12",
          900: "#0d161f",
          800: "#14222f",
          700: "#1f3244",
        },
        turf: {
          500: "#10b981",
          400: "#34d399",
          600: "#059669",
        },
      },
    },
  },
  plugins: [],
};
