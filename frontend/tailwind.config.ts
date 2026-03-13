import type { Config } from 'tailwindcss'

const config: Config = {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'hsl(var(--background))',
        foreground: 'hsl(var(--foreground))',
        card: 'hsl(var(--card))',
        'card-foreground': 'hsl(var(--card-foreground))',
        primary: 'hsl(var(--primary))',
        'primary-foreground': 'hsl(var(--primary-foreground))',
        secondary: 'hsl(var(--secondary))',
        'secondary-foreground': 'hsl(var(--secondary-foreground))',
        muted: 'hsl(var(--muted))',
        'muted-foreground': 'hsl(var(--muted-foreground))',
        accent: 'hsl(var(--accent))',
        'accent-foreground': 'hsl(var(--accent-foreground))',
        border: 'hsl(var(--border))',
        input: 'hsl(var(--input))',
        ring: 'hsl(var(--ring))',
      },
      fontFamily: {
        sans: ['Manrope', 'Segoe UI', 'sans-serif'],
        serif: ['Literata', 'Georgia', 'serif'],
      },
      boxShadow: {
        panel: '0 30px 80px rgba(40, 31, 17, 0.12)',
      },
      backgroundImage: {
        grain:
          'radial-gradient(circle at top, rgba(194, 137, 74, 0.16), transparent 30%), linear-gradient(135deg, rgba(248, 240, 227, 0.95), rgba(235, 226, 208, 0.92))',
      },
    },
  },
  plugins: [],
}

export default config
