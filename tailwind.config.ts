import type { Config } from 'tailwindcss';
import tailwindcssAnimate from 'tailwindcss-animate';

const config: Config = {
  darkMode: ['class'],
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        graphite: {
          900: 'var(--color-graphite-900)',
          800: 'var(--color-graphite-800)',
          700: 'var(--color-graphite-700)',
        },
        surface: 'var(--color-surface)',
        ember: {
          DEFAULT: 'var(--color-ember)',
          hover: 'var(--color-ember-hover)',
          tint: 'var(--color-ember-tint)',
        },
        success: {
          DEFAULT: 'var(--color-success)',
          tint: 'var(--color-success-tint)',
        },
        warning: {
          DEFAULT: 'var(--color-warning)',
          tint: 'var(--color-warning-tint)',
        },
        danger: {
          DEFAULT: 'var(--color-danger)',
          tint: 'var(--color-danger-tint)',
        },
        info: {
          DEFAULT: 'var(--color-info)',
          tint: 'var(--color-info-tint)',
        },
        border: 'var(--color-border)',
        input: 'var(--color-input-border)',
        ring: 'var(--color-ember)',
        background: 'var(--color-surface)',
        foreground: 'var(--color-text-primary)',
        card: {
          DEFAULT: 'var(--color-card)',
          foreground: 'var(--color-text-primary)',
        },
        muted: {
          DEFAULT: 'var(--color-muted)',
          foreground: 'var(--color-text-muted)',
        },
        primary: {
          DEFAULT: 'var(--color-ember)',
          foreground: '#FFFFFF',
        },
        secondary: {
          DEFAULT: 'var(--color-graphite-800)',
          foreground: '#FFFFFF',
        },
        destructive: {
          DEFAULT: 'var(--color-danger)',
          foreground: '#FFFFFF',
        },
      },
      fontFamily: {
        heading: ['Sora', 'Noto Sans Ethiopic', 'sans-serif'],
        sans: ['Inter', 'Noto Sans Ethiopic', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        card: 'var(--radius-card)',
        input: 'var(--radius-input)',
        lg: 'var(--radius-card)',
        md: 'var(--radius-input)',
        sm: '6px',
      },
      boxShadow: {
        card: 'var(--shadow-card)',
        elevated: 'var(--shadow-elevated)',
        modal: 'var(--shadow-modal)',
      },
      transitionTimingFunction: {
        ornix: 'var(--ease-ornix)',
      },
      transitionDuration: {
        page: '200ms',
        sidebar: '220ms',
        modal: '180ms',
        popover: '120ms',
      },
    },
  },
  plugins: [tailwindcssAnimate],
};

export default config;
