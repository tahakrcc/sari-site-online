export const STORE_PRODUCTS = [
  {
    productId: 'com.sariaraba.app.coins75k',
    coins: 75_000,
    fallbackPriceTry: 19.9,
    bonusPromotionCount: 0,
    label: 'Temel Paket',
    popular: false,
  },
  {
    productId: 'com.sariaraba.app.coins160k',
    coins: 160_000,
    fallbackPriceTry: 39.9,
    bonusPromotionCount: 0,
    label: 'Başlangıç Paketi',
    popular: false,
  },
  {
    productId: 'com.sariaraba.app.coins425k',
    coins: 425_000,
    fallbackPriceTry: 99.9,
    bonusPromotionCount: 0,
    label: 'Avantajlı Paket',
    popular: true,
  },
  {
    productId: 'com.sariaraba.app.coins900k',
    coins: 900_000,
    fallbackPriceTry: 199.9,
    bonusPromotionCount: 2,
    label: 'Büyük Paket',
    popular: false,
  },
  {
    productId: 'com.sariaraba.app.coins2m',
    coins: 2_000_000,
    fallbackPriceTry: 399.9,
    bonusPromotionCount: 5,
    label: 'Mega Paket',
    popular: false,
  },
] as const;

export type StoreProductId = (typeof STORE_PRODUCTS)[number]['productId'];

export function storeProductById(productId: string) {
  return STORE_PRODUCTS.find((product) => product.productId === productId) ?? null;
}
