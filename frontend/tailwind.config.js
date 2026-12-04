/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,ts,jsx,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#f2f7f4',
          100: '#e1ede6',
          200: '#c5dcce',
          300: '#9dc2ad',
          400: '#6fa286',
          500: '#4c8466',
          600: '#396950',
          700: '#2d5440',
          800: '#254435',
          900: '#163B2B', // Deep forest green
          950: '#0c2219',
        },
        honey: {
          50: '#fdfaf2',
          100: '#fbf3e0',
          200: '#f7e4be',
          300: '#f1cf93',
          400: '#e8b562',
          500: '#D9A441', // Honey gold
          600: '#c48931',
          700: '#a36b28',
          800: '#835427',
          900: '#6d4523',
        },
        cream: {
          50: '#fcfbf8',
          100: '#F8F5EC', // Warm cream
          200: '#f1ede1',
          300: '#e4dece',
          400: '#cfc6b0',
        },
        sage: {
          50: '#f6f8f5',
          100: '#edf1ea',
          200: '#dce3d6',
          300: '#c2d1b9',
          400: '#A8B99A', // Soft sage
          500: '#889e77',
          600: '#6b805c',
        },
        charcoal: {
          700: '#36423a',
          800: '#202923', // Charcoal
          900: '#151c17',
          950: '#0a0e0c',
        }
      },
      fontFamily: {
        sans: ['Plus Jakarta Sans', 'Inter', 'system-ui', 'sans-serif'],
        serif: ['Playfair Display', 'Georgia', 'serif'],
        mono: ['JetBrains Mono', 'Menlo', 'monospace']
      },
      boxShadow: {
        'soft': '0 4px 20px -2px rgba(22, 59, 43, 0.06)',
        'premium': '0 12px 36px -4px rgba(22, 59, 43, 0.12), 0 4px 12px -2px rgba(217, 164, 65, 0.08)',
        'gold-glow': '0 0 25px -3px rgba(217, 164, 65, 0.35)',
      }
    },
  },
  plugins: [],
}
