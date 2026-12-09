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
        indigoBrand: {
          DEFAULT: '#4F46E5',
          hover: '#4338CA',
          violet: '#7C3AED',
          soft: '#EEF2FF',
          border: '#C7D2FE',
          dark: '#6366F1',
        },
        obsidian: '#0F172A',
        alabaster: '#F8F9FC',
      },
    },
  },
  plugins: [],
};

export default config;
