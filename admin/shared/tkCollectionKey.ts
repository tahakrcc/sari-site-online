export const collectionKeyFor = (brand: string, model: string, specialName: string) =>
  `${brand}-${model}-${specialName}`.toLocaleLowerCase('tr-TR').normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
