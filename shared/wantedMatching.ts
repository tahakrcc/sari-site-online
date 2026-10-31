// Tek bir anahtar hem garaj aramasında hem satış doğrulamasında kullanılır.
export function wantedVehicleKey(brand: string, model: string): string {
  return JSON.stringify([
    brand.trim().normalize('NFC').toLocaleLowerCase('tr-TR'),
    model.trim().normalize('NFC').toLocaleLowerCase('tr-TR'),
  ]);
}
