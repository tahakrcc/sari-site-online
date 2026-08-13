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

export const shadow = {
  boxShadow: '0 1px 3px rgba(17, 17, 17, 0.04)',
} as const;
