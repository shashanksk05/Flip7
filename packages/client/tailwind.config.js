/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { 950: '#07070a', 900: '#0c0c11', 850: '#111118', 800: '#16161f', 700: '#1f1f2b', 600: '#2a2a38', 500: '#3a3a4c' },
        gold: { 50: '#fbf6e8', 100: '#f4e7c3', 200: '#ead18a', 300: '#dfbb5c', 400: '#d4a53c', 500: '#b98a2a', 600: '#946b1f', 700: '#6e4f18' },
        ivory: '#f3ede1',
      },
      fontFamily: {
        display: ['"Playfair Display Variable"', 'Georgia', 'serif'],
        sans: ['"Manrope Variable"', 'system-ui', 'sans-serif'],
      },
      boxShadow: {
        card: '0 10px 30px -10px rgba(0,0,0,0.8), 0 2px 6px rgba(0,0,0,0.6)',
        glow: '0 0 0 1px rgba(223,187,92,0.5), 0 0 24px rgba(223,187,92,0.25)',
      },
    },
  },
  plugins: [],
};
