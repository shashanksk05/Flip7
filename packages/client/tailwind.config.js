/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        // Light surfaces: 950 is the page, 900 is a raised panel, lower numbers are tinted fills.
        surface: { 950: '#f4f2fb', 900: '#ffffff', 850: '#fbfaff', 800: '#f1eefa', 700: '#e6e1f7', 600: '#d6cfee', 500: '#bdb3e3' },
        fg: '#1d1838',
        brand: { 50: '#eff0ff', 100: '#e0e1ff', 200: '#c4c3ff', 300: '#a29cfb', 400: '#7f74f5', 500: '#6152ec', 600: '#4f3fd6', 700: '#3e30ad', 800: '#2f2585', 900: '#211a5c' },
        accent: { 300: '#ffb199', 400: '#ff8a6b', 500: '#ff6a4d', 600: '#e9502f' },
        sun: { 300: '#ffe08a', 400: '#ffcf4d', 500: '#f6b81c' },
      },
      fontFamily: {
        display: ['"Outfit Variable"', 'system-ui', 'sans-serif'],
        sans: ['"Manrope Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 6px 16px -6px rgba(40,30,110,0.35), 0 1px 3px rgba(40,30,110,0.18)',
        glow: '0 0 0 2px rgba(97,82,236,0.55), 0 10px 30px -8px rgba(97,82,236,0.45)',
        soft: '0 18px 50px -24px rgba(40,30,110,0.35)',
      },
    },
  },
  plugins: [],
};
