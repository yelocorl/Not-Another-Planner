// Slate greys are tinted with the active theme's hue, so every shade belongs to the same family.
const tint = (s, l) => `hsl(var(--hue) ${s}% ${l}% / <alpha-value>)`;
export default {
  darkMode: 'class',
  content: ['./public/index.html', './public/app.js'],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'system-ui', 'sans-serif'], mono: ['JetBrains Mono', 'monospace'] },
      colors: { slate: { 100: tint(30, 96), 200: tint(25, 91), 300: tint(20, 83), 400: tint(15, 66), 500: tint(14, 50), 600: tint(16, 38), 900: tint(30, 11), 950: tint(35, 6) } },
    },
  },
};
