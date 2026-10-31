import { runtimeLocaleTag } from '@/lib/runtimeLocale';
import { isUnlimitedMoneyValue } from '@/shared/economyPrivileges';

export const formatPrice = (value: number) => isUnlimitedMoneyValue(value)
  ? 'Sınırsız ₺'
  : `${new Intl.NumberFormat(runtimeLocaleTag()).format(value)} ₺`;
export const formatMileage = (value: number) => {
  if (value === 0) return '0 km (Sıfır)';
  return `${new Intl.NumberFormat(runtimeLocaleTag()).format(value)} km`;
};
