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
        cobalt: {
          DEFAULT: '#1D4ED8',
          hover: '#1E40AF',
          dark: '#3B82F6',
        },
        obsidian: '#09090B',
        porcelain: '#F9F9FB',
      },
    },
  },
  plugins: [],
};

export default config;
