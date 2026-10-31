export function wantedPriceRange(marketValue: number) {
  if (!Number.isSafeInteger(marketValue) || marketValue <= 0) throw new Error('Piyasa değeri geçersiz.');
  return { min: Math.ceil(marketValue * 0.8), max: Math.floor(marketValue * 1.2) };
}
