type VehicleEventFeedItem = {
  _id: string;
  _creationTime: number;
};

/**
 * Convex'in birden fazla araç sayfasından getirdiği olayları tek akışta tutar.
 * Reaktif sayfa birleşiminde aynı kimlik yeniden görünse bile kart çoğalmaz;
 * yeni yüklenen sayfalar da bütün akışın tarih sırasını bozmaz.
 */
export function normalizeVehicleEventFeed<T extends VehicleEventFeedItem>(items: readonly T[]): T[] {
  const uniqueById = new Map<string, T>();
  for (const item of items) uniqueById.set(item._id, item);

  return [...uniqueById.values()].sort((left, right) =>
    right._creationTime - left._creationTime || right._id.localeCompare(left._id),
  );
}
