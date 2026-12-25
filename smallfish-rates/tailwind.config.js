/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    './app/**/*.{js,jsx}',
    './components/**/*.{js,jsx}',
  ],
  theme: {
    extend: {
      // the tokens of Tail Light, taillight/taillight.css
      colors: {
        page: 'var(--tl-page)',
        deep: 'var(--tl-deep)',
        rule: 'var(--tl-rule)',
        raised: 'var(--tl-raised)',
        quiet: 'var(--tl-quiet)',
        soft: 'var(--tl-soft)',
        text: 'var(--tl-text)',
        light: 'var(--tl-light)',
      },
      fontFamily: {
        sans: 'var(--tl-font)',
      },
    },
  },
  plugins: [],
};
