import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        forest: {
          950: '#0F1611', // darkest background
          900: '#16211A',
          800: '#1E2B23', // cards
          700: '#293A2F', // borders, dividers
          600: '#3A5041',
          500: '#4F6B54',
        },
        sage: {
          400: '#7D9270',
          300: '#9CAE8E',
          200: '#B9BFA8', // muted text
          100: '#D6DAC8',
        },
        cream: '#EDEAE0', // body text
        honey: {
          500: '#E5B769', // accent: primary buttons
          400: '#EFC983',
          600: '#C99B4B',
        },
        clay: '#8C6B52', // secondary warm (location tags)
      },
      fontFamily: {
        sans: ['system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      borderRadius: {
        xl: '0.875rem',
        '2xl': '1.25rem',
      },
      boxShadow: {
        card: '0 1px 2px rgba(0,0,0,.28), 0 8px 24px -12px rgba(0,0,0,.5)',
      },
    },
  },
  plugins: [],
};

export default config;
