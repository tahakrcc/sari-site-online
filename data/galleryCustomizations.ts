export type GalleryCustomizationId = 'flag-pair' | 'roof-flag' | 'annex' | 'luxury-interior';

export type GalleryCustomization = {
  id: GalleryCustomizationId;
  title: string;
  description: string;
  category: 'Dış Mekân' | 'Bina';
  price: number;
  minimumTier: 1 | 2 | 3;
};

export const galleryCustomizations: GalleryCustomization[] = [
  { id: 'flag-pair', title: 'Giriş Flamaları', description: 'Galeri girişinin iki yanına siyah-sarı flamalar ekler.', category: 'Dış Mekân', price: 125_000, minimumTier: 1 },
  { id: 'roof-flag', title: 'Çatı Bayrağı', description: 'Binanın çatısına sarı-siyah galeri bayrağı ekler.', category: 'Dış Mekân', price: 85_000, minimumTier: 1 },
  { id: 'annex', title: 'Ek Sergi Binası', description: 'Yan sergi bölümünü açar ve kalıcı +5 aktif ilan hakkı sağlar. Görünümü kapatmak bu hakkı azaltmaz.', category: 'Bina', price: 450_000, minimumTier: 2 },
  // Keep the legacy ID so previous purchases retain ownership after the visible exterior redesign.
  { id: 'luxury-interior', title: 'Cephe Aydınlatması', description: 'Galerinin ön cephesine sarı ışık şeritleri ekler.', category: 'Dış Mekân', price: 300_000, minimumTier: 1 },
];

export function galleryCustomizationById(id: string) {
  return galleryCustomizations.find((item) => item.id === id);
}
