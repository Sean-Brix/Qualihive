import type { TextStyle } from 'react-native';

/**
 * The visual language for Qualihive: light amber surfaces, dark amber
 * controls and warm brown text, with a matching amber night palette.
 */
export const brand = {
  honey: '#E4A12D',
  honeyLight: '#F5C86A',
  amber: '#8A4B08',
  ink: '#3D280D',
  parchment: '#FFF8EB',
} as const;

export interface ColorScheme {
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondary: string;
  onSecondary: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  surface: string;
  onSurface: string;
  onSurfaceVariant: string;
  surfaceContainerHighest: string;
  outline: string;
  outlineVariant: string;
  error: string;
  onError: string;
  errorContainer: string;
  onErrorContainer: string;
  shadow: string;
  /** Screen background. */
  scaffold: string;
  /** Card background. */
  card: string;
  inputFill: string;
  snackBar: string;
  onSnackBar: string;
}

export const lightScheme: ColorScheme = {
  primary: brand.amber,
  onPrimary: '#FFFFFF',
  primaryContainer: '#FFE6B7',
  onPrimaryContainer: '#4F2D08',
  secondary: '#9A6100',
  onSecondary: '#FFFFFF',
  secondaryContainer: '#FFF0CB',
  onSecondaryContainer: '#563300',
  tertiary: '#A47124',
  surface: '#FFFCF5',
  onSurface: '#332414',
  onSurfaceVariant: '#756149',
  surfaceContainerHighest: '#F0E2CC',
  outline: '#95806A',
  outlineVariant: '#E8D6B9',
  error: '#B74336',
  onError: '#FFFFFF',
  errorContainer: '#FFDAD5',
  onErrorContainer: '#410E0B',
  shadow: '#000000',
  scaffold: brand.parchment,
  card: '#FFFCF6',
  inputFill: 'rgba(255,255,255,0.78)',
  snackBar: brand.ink,
  onSnackBar: '#FFFFFF',
};

export const darkScheme: ColorScheme = {
  primary: '#F5BD5A',
  onPrimary: '#442A06',
  primaryContainer: '#67420C',
  onPrimaryContainer: '#FFE3AE',
  secondary: brand.honeyLight,
  onSecondary: '#3E2A0A',
  secondaryContainer: '#59401B',
  onSecondaryContainer: '#FFE7BB',
  tertiary: '#D1AA74',
  surface: '#21190F',
  onSurface: '#F6E8D5',
  onSurfaceVariant: '#D6C3A8',
  surfaceContainerHighest: '#3C3020',
  outline: '#A49176',
  outlineVariant: '#55442E',
  error: '#FFB4A9',
  onError: '#5F1A12',
  errorContainer: '#713128',
  onErrorContainer: '#FFDAD5',
  shadow: '#000000',
  scaffold: '#171109',
  card: '#281E12',
  inputFill: 'rgba(60,48,32,0.42)',
  snackBar: '#F4E6D1',
  onSnackBar: '#281E12',
};

/**
 * Green that reads as "good" in both themes without borrowing the seed
 * colour, which is amber and would be mistaken for a warning.
 */
export const statusColors = {
  acceptable: '#2E7D32',
  warning: '#E07B00',
} as const;

/** `#RRGGBB` (or `rgb(...)`) with an alpha applied, as an `rgba()` string. */
export function alpha(color: string, opacity: number): string {
  if (color.startsWith('rgba(')) {
    return color.replace(/,[^,]+\)$/, `,${opacity})`);
  }
  if (color.startsWith('rgb(')) {
    return color.replace('rgb(', 'rgba(').replace(')', `,${opacity})`);
  }
  const hex = color.replace('#', '');
  const full = hex.length === 3 ? hex.split('').map((c) => c + c).join('') : hex.slice(0, 6);
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${opacity})`;
}

export type TypographyVariant =
  | 'displaySmall'
  | 'headlineLarge'
  | 'headlineMedium'
  | 'headlineSmall'
  | 'titleLarge'
  | 'titleMedium'
  | 'titleSmall'
  | 'labelLarge'
  | 'labelMedium'
  | 'labelSmall'
  | 'bodyLarge'
  | 'bodyMedium'
  | 'bodySmall';

const type = (
  fontSize: number,
  fontWeight: TextStyle['fontWeight'],
  letterSpacing: number,
  lineHeightRatio: number,
): TextStyle => ({
  fontSize,
  fontWeight,
  letterSpacing,
  lineHeight: Math.round(fontSize * lineHeightRatio),
});

/** Material 3 sizes with the weight and tracking edits the Flutter theme made. */
export const typography: Record<TypographyVariant, TextStyle> = {
  displaySmall: type(36, '800', -1.3, 1.05),
  headlineLarge: type(32, '800', -0.9, 1.08),
  headlineMedium: type(28, '800', -0.6, 1.1),
  headlineSmall: type(24, '700', -0.4, 1.15),
  titleLarge: type(22, '700', -0.25, 1.27),
  titleMedium: type(16, '600', 0.15, 1.5),
  titleSmall: type(14, '500', 0.1, 1.43),
  labelLarge: type(14, '700', 0.1, 1.43),
  labelMedium: type(12, '500', 0.5, 1.33),
  labelSmall: type(11, '600', 0.25, 1.45),
  bodyLarge: type(16, '400', 0.5, 1.5),
  bodyMedium: type(14, '400', 0.25, 1.4),
  bodySmall: type(12, '400', 0.4, 1.35),
};

export const radii = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  pill: 999,
} as const;

export interface Theme {
  scheme: ColorScheme;
  isDark: boolean;
  text: typeof typography;
}
