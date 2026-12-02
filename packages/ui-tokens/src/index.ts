/**
 * EstateX design tokens — single source of truth for web (Tailwind) and
 * mobile (NativeWind / StyleSheet). Rebrand by editing `brand` and `palette`.
 */

export const brand = {
  name: 'EstateX',
  tagline: 'Dreams find home',
} as const;

export const palette = {
  forest: {
    50: '#F1F5F1',
    100: '#DDE8DE',
    200: '#B9CFBC',
    300: '#8FB195',
    400: '#64906C',
    500: '#4A7553',
    600: '#3C6145', // primary
    700: '#304E38',
    800: '#253C2B',
    900: '#1A2B1F',
  },
  ivory: {
    50: '#FDFCF9',
    100: '#F8F6F0',
    200: '#F0EDE4',
    300: '#E4E0D4',
  },
  charcoal: {
    400: '#8A8F8B',
    500: '#6B706C',
    600: '#4D524E',
    700: '#333733',
    800: '#1F2220',
    900: '#121412',
  },
  champagne: {
    300: '#E6D3A8',
    500: '#C6A15B',
    700: '#8F7038',
  },
  white: '#FFFFFF',
  red: '#D64545',
  amber: '#D99A29',
  blue: '#3B6FB6',
} as const;

export const colors = {
  primary: palette.forest[600],
  primaryPressed: palette.forest[700],
  primaryMuted: palette.forest[100],
  onPrimary: palette.white,
  accent: palette.champagne[500],
  background: palette.ivory[100],
  surface: palette.white,
  surfaceMuted: palette.ivory[200],
  border: palette.ivory[300],
  text: palette.charcoal[900],
  textSecondary: palette.charcoal[500],
  textMuted: palette.charcoal[400],
  danger: palette.red,
  warning: palette.amber,
  info: palette.blue,
  success: palette.forest[500],
  favorite: '#E53935',
  overlay: 'rgba(18,20,18,0.45)',
} as const;

export const spacing = {
  0: 0,
  1: 4,
  2: 8,
  3: 12,
  4: 16,
  5: 20,
  6: 24,
  8: 32,
  10: 40,
  12: 48,
  16: 64,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  '2xl': 32,
  full: 9999,
} as const;

export const typography = {
  fontFamily: {
    sans: 'System',
    display: 'System',
  },
  size: {
    xs: 12,
    sm: 13,
    base: 15,
    md: 17,
    lg: 20,
    xl: 24,
    '2xl': 30,
    '3xl': 36,
    '4xl': 44,
  },
  weight: {
    regular: '400',
    medium: '500',
    semibold: '600',
    bold: '700',
  },
  lineHeight: {
    tight: 1.15,
    normal: 1.4,
    relaxed: 1.6,
  },
} as const;

export const shadows = {
  sm: { shadowColor: '#121412', shadowOpacity: 0.06, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 },
  md: { shadowColor: '#121412', shadowOpacity: 0.08, shadowRadius: 14, shadowOffset: { width: 0, height: 6 }, elevation: 4 },
  lg: { shadowColor: '#121412', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 8 },
} as const;

export const breakpoints = { sm: 640, md: 768, lg: 1024, xl: 1280, '2xl': 1536 } as const;

export const motion = {
  duration: { fast: 150, base: 250, slow: 400, cinematic: 800 },
  easing: { standard: [0.2, 0, 0, 1], emphasized: [0.3, 0, 0, 1] },
} as const;

export const tokens = { brand, palette, colors, spacing, radius, typography, shadows, breakpoints, motion } as const;
export type Tokens = typeof tokens;
