export type MileageValueSettings = {
  value0To30kPercent: number;
  value30To80kPercent: number;
  value80To150kPercent: number;
  value150To250kPercent: number;
  value250kPlusPercent: number;
};

export const defaultMileageValueSettings: MileageValueSettings = {
  value0To30kPercent: 103,
  value30To80kPercent: 100,
  value80To150kPercent: 97,
  value150To250kPercent: 93,
  value250kPlusPercent: 88,
};

export function mileageValueMultiplier(mileage: number, settings: MileageValueSettings) {
  if (mileage < 30_000) return settings.value0To30kPercent / 100;
  if (mileage < 80_000) return settings.value30To80kPercent / 100;
  if (mileage < 150_000) return settings.value80To150kPercent / 100;
  if (mileage < 250_000) return settings.value150To250kPercent / 100;
  return settings.value250kPlusPercent / 100;
}

export function valueAfterMileage(
  referenceValue: number,
  referenceMileage: number,
  newMileage: number,
  settings: MileageValueSettings,
) {
  const referenceMultiplier = mileageValueMultiplier(referenceMileage, settings);
  const newMultiplier = mileageValueMultiplier(newMileage, settings);
  return Math.max(1, Math.round(referenceValue * newMultiplier / referenceMultiplier));
}
