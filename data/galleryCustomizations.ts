export type GalleryCustomizationId = 'flag-pair' | 'roof-flag' | 'annex' | 'luxury-interior';

export type GalleryCustomization = {
  id: GalleryCustomizationId;
  title: string;
  description: string;
  category: 'Dış Mekân' | 'Bina' | 'İç Tasarım';
  price: number;
  minimumTier: 1 | 2 | 3;
};

export const galleryCustomizations: GalleryCustomization[] = [
  { id: 'flag-pair', title: 'Galeri Flamaları', description: 'Girişin iki yanına galeri adını taşıyan dikey flamalar ekler.', category: 'Dış Mekân', price: 125_000, minimumTier: 1 },
  { id: 'roof-flag', title: 'Çatı Bayrağı', description: 'Binanın çatısına galeri kısaltmasını taşıyan sarı-siyah kurumsal bayrak ekler.', category: 'Dış Mekân', price: 85_000, minimumTier: 1 },
  { id: 'annex', title: 'Ek Sergi Binası', description: 'Galerinin yanına cam cepheli küçük bir sergi bölümü kurar.', category: 'Bina', price: 450_000, minimumTier: 2 },
  { id: 'luxury-interior', title: 'Lüks İç Tasarım', description: 'Resepsiyon, sıcak zemin, ışık şeritleri ve dinlenme alanı ekler.', category: 'İç Tasarım', price: 300_000, minimumTier: 1 },
];

export function galleryCustomizationById(id: string) {
  return galleryCustomizations.find((item) => item.id === id);
}
