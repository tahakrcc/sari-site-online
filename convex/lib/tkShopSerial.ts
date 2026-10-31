export function makeSerialNumber(number: number, stock: number, rarity: 'rare' | 'unique') {
  return rarity === 'unique' ? '#001' : `#${String(number).padStart(3, '0')}/${String(stock).padStart(3, '0')}`;
}

export function makeCollectibleSerialNumber(number: number) {
  return String(number).padStart(5, '0');
}
