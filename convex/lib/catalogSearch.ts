export function catalogSearchText(brand: string, model: string) {
  return `${brand.trim()} ${model.trim()}`.toLocaleLowerCase('tr-TR');
}
