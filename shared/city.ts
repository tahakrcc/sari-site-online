import { provinces } from '../data/locations';
const key = (value: string) => value.trim().toLocaleLowerCase('tr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i');
const cities = new Map(provinces.map(city => [key(city), city]));
export function canonicalCity(value: string): string {
  return cities.get(key(value)) ?? value.trim();
}
