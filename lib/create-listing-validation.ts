export type CreateListingValidationField =
  | 'vehicle'
  | 'title'
  | 'location'
  | 'price'
  | 'description'
  | 'photos'
  | 'condition';

export type CreateListingDraftValidation = {
  hasVehicle: boolean;
  title: string;
  location: string;
  price: number;
  description: string;
  photoCount: number;
  hasDamage: boolean;
  declarationLoading: boolean;
};

export type CreateListingValidationError = {
  field: CreateListingValidationField;
  message: string;
};

export function firstCreateListingError(draft: CreateListingDraftValidation): CreateListingValidationError | null {
  if (!draft.hasVehicle) return { field: 'vehicle', message: 'İlan vereceğin aracı seçmelisin.' };
  if (draft.title.trim().length < 3) return { field: 'title', message: 'İlan başlığı en az 3 karakter olmalı.' };
  if (!draft.location.trim()) return { field: 'location', message: 'İlan konumunu seçmelisin.' };
  if (!Number.isFinite(draft.price) || draft.price <= 0) return { field: 'price', message: 'Geçerli bir satış fiyatı girmelisin.' };
  if (draft.description.trim().length < 10) return { field: 'description', message: 'İlan açıklaması en az 10 karakter olmalı.' };
  if (draft.photoCount < 1) return { field: 'photos', message: 'İlanı yayınlamak için en az 1 fotoğraf çekmelisin.' };
  if (draft.photoCount > 4) return { field: 'photos', message: 'İlana en fazla 4 fotoğraf ekleyebilirsin.' };
  if (draft.hasDamage) return { field: 'condition', message: 'Hasarlı aracı ilana koymadan önce tamir ettirmelisin.' };
  if (draft.declarationLoading) return { field: 'condition', message: 'Araç bilgileri hazırlanıyor. Kısa bir süre sonra tekrar dene.' };
  return null;
}
