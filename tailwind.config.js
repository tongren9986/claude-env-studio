/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans SC"', '"Microsoft YaHei UI"', "sans-serif"],
        mono: ['"IBM Plex Mono"', "Consolas", "monospace"],
      },
      colors: {
        canvas: "#F5F2EB",
        surface: "#FFFFFF",
        "surface-muted": "#ECE8DF",
        ink: "#16181A",
        "ink-muted": "#5C6168",
        accent: "#B85635",
        "accent-soft": "#F4E4DD",
        ok: "#0E855B",
        "ok-soft": "#E2F4EC",
        warn: "#B9720D",
        "warn-soft": "#FBF0DA",
        fail: "#C23B34",
        "fail-soft": "#FCE6E5",
      },
    },
  },
  plugins: [],
};
