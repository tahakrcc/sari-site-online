// Modellerin kaynak ölçüleri tutarsız; vitrindeki göreli boyu araç sınıfı belirler.
export const DEFAULT_VEHICLE_FOOTPRINT = 4.2;

export const VEHICLE_CATEGORY_FOOTPRINT: Record<string, number> = {
  motorcycle: 2.3,
  atv: 3.0,
  utv: 3.3,
  automobile: 4.2,
  electric: 4.2,
  classic: 4.2,
  suv: 4.9,
  commercial: 5.5,
  caravan: 6.2,
  marine: 6.8,
};

// Kaynak GLB'lerin bazılarında dikey ölçü (özellikle motosikletlerde) gerçek
// ayak izine göre aşırı büyük. Yalnız uzunluğa göre ölçeklemek bu modelleri
// otomobil ve teknelerin üstüne taşır.
export const DEFAULT_VEHICLE_MAX_HEIGHT = 2.8;
export const VEHICLE_CATEGORY_MAX_HEIGHT: Record<string, number> = {
  motorcycle: 1.8,
  atv: 2.0,
  utv: 2.2,
  automobile: 2.3,
  electric: 2.3,
  classic: 2.3,
  suv: 2.8,
  commercial: 3.3,
  caravan: 3.6,
  marine: 5.0,
};

export function vehicleDisplayScale(
  category: string | undefined,
  footprint: number,
  height: number,
  targetFootprint?: number,
): number {
  const horizontalTarget = targetFootprint ?? (category ? VEHICLE_CATEGORY_FOOTPRINT[category] : undefined) ?? DEFAULT_VEHICLE_FOOTPRINT;
  const maxHeight = (category ? VEHICLE_CATEGORY_MAX_HEIGHT[category] : undefined) ?? DEFAULT_VEHICLE_MAX_HEIGHT;
  const horizontalScale = horizontalTarget / (Number.isFinite(footprint) && footprint > 0 ? footprint : 1);
  const verticalScale = maxHeight / (Number.isFinite(height) && height > 0 ? height : 1);
  return Math.min(horizontalScale, verticalScale);
}
