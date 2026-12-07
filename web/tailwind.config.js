/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  darkMode: 'class',
  theme: {
    extend: {
      screens: {
        'xs': '360px',
      },
      colors: {
        // Dynamic CSS-Variable Theme Tokens (Light & Dark Modes)
        background: 'rgb(var(--sw-bg-rgb) / <alpha-value>)',
        surface: {
          deepest: 'rgb(var(--sw-surface-deepest-rgb) / <alpha-value>)',
          DEFAULT: 'rgb(var(--sw-surface-rgb) / <alpha-value>)',
          elevated: 'rgb(var(--sw-surface-elevated-rgb) / <alpha-value>)',
          hover: 'rgb(var(--sw-surface-hover-rgb) / <alpha-value>)',
          border: 'var(--sw-glass-border)'
        },
        hairline: 'var(--sw-glass-border)',
        hairlineLight: 'var(--sw-glass-border-strong)',
        accent: {
          DEFAULT: 'rgb(var(--sw-accent-rgb) / <alpha-value>)',
          hover: 'rgb(var(--sw-accent-hover-rgb) / <alpha-value>)',
          muted: 'rgba(var(--sw-accent-rgb) / 0.14)',
          text: 'rgb(var(--sw-accent-text-rgb) / <alpha-value>)',
          contrast: 'rgb(var(--sw-accent-contrast-rgb) / <alpha-value>)'
        },
        primary: {
          DEFAULT: 'rgb(var(--sw-primary-rgb) / <alpha-value>)',
          hover: 'rgb(var(--sw-primary-hover-rgb) / <alpha-value>)',
          light: 'rgb(var(--sw-primary-rgb) / <alpha-value>)',
          dark: 'rgb(var(--sw-primary-contrast-rgb) / <alpha-value>)'
        },
        secondary: {
          DEFAULT: 'rgb(var(--sw-accent-rgb) / <alpha-value>)',
          hover: 'rgb(var(--sw-accent-hover-rgb) / <alpha-value>)',
          light: 'rgb(var(--sw-accent-text-rgb) / <alpha-value>)'
        },
        text: {
          DEFAULT: 'rgb(var(--sw-text-primary-rgb) / <alpha-value>)',
          primary: 'rgb(var(--sw-text-primary-rgb) / <alpha-value>)',
          secondary: 'rgb(var(--sw-text-secondary-rgb) / <alpha-value>)',
          muted: 'rgb(var(--sw-text-muted-rgb) / <alpha-value>)'
        },
        semantic: {
          success: 'rgb(var(--sw-success-rgb) / <alpha-value>)',
          error: 'rgb(var(--sw-error-rgb) / <alpha-value>)',
          warning: 'rgb(var(--sw-warning-rgb) / <alpha-value>)'
        }
      },
      fontFamily: {
        sans: ['Inter', '-apple-system', 'BlinkMacSystemFont', 'Segoe UI', 'Roboto', 'sans-serif'],
        mono: ['ui-monospace', 'SFMono-Regular', 'Menlo', 'Monaco', 'Consolas', 'monospace']
      },
      borderRadius: {
        'control': '10px',
        'card': '16px',
        'panel': '20px'
      },
      boxShadow: {
        'subtle': 'var(--sw-shadow-card)',
        'highlight': 'var(--sw-glass-inner-glow)'
      }
    },
  },
  plugins: [],
}
