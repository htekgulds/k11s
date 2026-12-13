/** @type {import('tailwindcss').Config} */

// Colors are CSS variables holding "R G B" channels (see kubeview.css) so
// Tailwind opacity modifiers (bg-success/10) work in both themes.
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`;

export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: ["class", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: v("bg"),
        surface: v("surface"),
        "surface-2": v("surface-2"),
        line: v("line"),
        "line-strong": v("line-strong"),
        fg: v("fg"),
        "fg-2": v("fg-2"),
        muted: v("muted"),
        faint: v("faint"),
        primary: v("primary"),
        success: v("success"),
        warning: v("warning"),
        danger: v("danger"),
        info: v("info"),
        code: v("code"),
        kbd: v("kbd"),
      },
      fontFamily: {
        sans: ["Inter Variable", "Inter", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["JetBrains Mono Variable", "JetBrains Mono", "ui-monospace", "monospace"],
      },
      boxShadow: {
        pop: "0 10px 30px rgb(0 0 0 / var(--shadow-alpha))",
      },
      animation: {
        "fade-in": "fadeIn 0.13s ease",
      },
      keyframes: {
        fadeIn: {
          "0%": { opacity: "0", transform: "translateY(-4px)" },
          "100%": { opacity: "1", transform: "translateY(0)" },
        },
      },
    },
  },
  plugins: [],
};
