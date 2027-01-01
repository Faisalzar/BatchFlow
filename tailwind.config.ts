import type { Config } from 'tailwindcss';

const config: Config = {
  darkMode: 'class',
  content: ['./src/**/*.{js,ts,jsx,tsx,mdx}'],
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-poppins)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        heading: ['var(--font-poppins)', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['var(--font-mono)', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        ruby: {
          DEFAULT: '#BE123C',
          hover: '#9F1239',
          bright: '#E11D48',
          rose: '#FDA4AF',
        },
        cobalt: {
          DEFAULT: '#BE123C',
          hover: '#9F1239',
          dark: '#E11D48',
        },
        obsidian: '#0E0307',
        porcelain: '#EBE3E2',
      },
    },
  },
  plugins: [],
};

export default config;
