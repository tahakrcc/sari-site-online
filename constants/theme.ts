export const colors = {
  primary: '#FFD21C',
  primaryDark: '#C99D00',
  brandBlue: '#23688F',
  brandBlueDark: '#194F70',
  ink: '#1D1D1D',
  text: '#303030',
  muted: '#6B6B6B',
  subtle: '#999999',
  background: '#F5F5F5',
  surface: '#FFFFFF',
  border: '#DCDCDC',
  success: '#17815E',
  successSoft: '#E8F5EF',
  danger: '#D54848',
  info: '#285B91',
  infoSoft: '#EAF1F8',
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const radius = {
  sm: 3,
  md: 6,
  lg: 8,
  pill: 999,
} as const;

// Mobil ekranlarda tekrar kullanılacak okunabilirlik ve dokunma standartları.
// Eski ekranlar aşamalı olarak bu değerleri kullanacak; böylece tasarım dili
// tek seferde kırılmadan ortak bir ölçeğe taşınabilir.
export const typography = {
  caption: 11,
  meta: 12,
  body: 14,
  bodyStrong: 14,
  section: 16,
  title: 20,
  display: 28,
} as const;

export const controlSize = {
  touch: 44,
  input: 48,
  button: 50,
} as const;

export const shadow = {
  boxShadow: '0 1px 3px rgba(17, 17, 17, 0.04)',
} as const;
