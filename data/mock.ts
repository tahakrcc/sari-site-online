import { runtimeLocaleTag } from '@/lib/runtimeLocale';

export const formatPrice = (value: number) => `${new Intl.NumberFormat(runtimeLocaleTag()).format(value)} ₺`;
export const formatMileage = (value: number) => {
  if (value === 0) return '0 km (Sıfır)';
  return `${new Intl.NumberFormat(runtimeLocaleTag()).format(value)} km`;
};
