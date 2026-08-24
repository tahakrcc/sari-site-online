import { v } from 'convex/values';

import { internalMutation } from '../_generated/server';
import type { Doc } from '../_generated/dataModel';

// Mükerrer araç ve kondisyon kayıtlarını temizler.
//
// Kök sorun: Convex index'leri benzersizliği garanti ETMEZ. Bir insert yolu var
// olan bir gameId için tekrar çalıştığında (seed/generate tekrarı, yeniden üretim)
// aynı `gameId` ile birden çok `vehicles` satırı ya da aynı `vehicleGameId` ile
// birden çok `vehicleConditions` satırı oluşabilir. Bu durumda `.unique()` çağrıları
// "returned more than one result" hatasıyla patlar ve İlanlarım / İlan ver / Galeri
// ekranları çöker.
//
// Bu iş güvenlidir: mükerrer araç satırları AYNI gameId'yi paylaştığı için tüm
// referanslar (listings, offers, transactions, ...) zaten bu gameId'ye bakar;
// fazlalık satır silinince referanslar otomatik olarak tek kalan (canonical) satıra
// çözülür — ayrıca re-point gerekmez.
//
// Çalıştırma sırası:
//   1) Önce durum tespiti (hiçbir şey silmez):
//        npx convex run migrations/dedupeVehicleData:analyze '{}'
//   2) Kondisyon fazlalıklarını temizle (önce dryRun, sonra gerçek):
//        npx convex run migrations/dedupeVehicleData:dedupeConditions '{}'
//        npx convex run migrations/dedupeVehicleData:dedupeConditions '{"dryRun": false}'
//   3) Araç fazlalıklarını temizle (önce dryRun, sonra gerçek):
//        npx convex run migrations/dedupeVehicleData:dedupeVehicles '{}'
//        npx convex run migrations/dedupeVehicleData:dedupeVehicles '{"dryRun": false}'

// Bir gruptaki mükerrerlerden hangisinin KORUNACAĞINI seçer.
// Oyuncuya ait satır sistem satırından önce gelir; eşitlikte en eski kayıt korunur.
function pickCanonicalVehicle(rows: Doc<'vehicles'>[]): Doc<'vehicles'> {
  return [...rows].sort((a, b) => {
    const aPlayer = a.ownerType === 'player' ? 0 : 1;
    const bPlayer = b.ownerType === 'player' ? 0 : 1;
    if (aPlayer !== bPlayer) return aPlayer - bPlayer;
    return a._creationTime - b._creationTime;
  })[0];
}

export const analyze = internalMutation({
  args: {},
  returns: v.object({
    vehicleGroups: v.number(),
    duplicateVehicleGroups: v.number(),
    extraVehicleRows: v.number(),
    conditionGroups: v.number(),
    duplicateConditionGroups: v.number(),
    extraConditionRows: v.number(),
    sampleVehicleGameIds: v.array(v.string()),
    sampleConditionGameIds: v.array(v.string()),
  }),
  handler: async (ctx) => {
    const vehicles = await ctx.db.query('vehicles').collect();
    const byGameId = new Map<string, number>();
    for (const v of vehicles) byGameId.set(v.gameId, (byGameId.get(v.gameId) ?? 0) + 1);
    const dupVehicles = [...byGameId.entries()].filter(([, n]) => n > 1);

    const conditions = await ctx.db.query('vehicleConditions').collect();
    const byVehicle = new Map<string, number>();
    for (const c of conditions) byVehicle.set(c.vehicleGameId, (byVehicle.get(c.vehicleGameId) ?? 0) + 1);
    const dupConditions = [...byVehicle.entries()].filter(([, n]) => n > 1);

    return {
      vehicleGroups: byGameId.size,
      duplicateVehicleGroups: dupVehicles.length,
      extraVehicleRows: dupVehicles.reduce((sum, [, n]) => sum + (n - 1), 0),
      conditionGroups: byVehicle.size,
      duplicateConditionGroups: dupConditions.length,
      extraConditionRows: dupConditions.reduce((sum, [, n]) => sum + (n - 1), 0),
      sampleVehicleGameIds: dupVehicles.slice(0, 10).map(([id]) => id),
      sampleConditionGameIds: dupConditions.slice(0, 10).map(([id]) => id),
    };
  },
});

// vehicleConditions: her vehicleGameId için en eski kaydı tut, gerisini sil.
// Kondisyon türetilmiş veridir; en eski kayıt kanonik olandır (sonraki mükerrer
// insert'ler yanlışlıkla oluşmuştur). İnceleme güncellemeleri mevcut satırı patch
// ettiği için en eskiyi korumak güvenlidir.
export const dedupeConditions = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({ duplicateGroups: v.number(), deleted: v.number(), dryRun: v.boolean() }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const conditions = await ctx.db.query('vehicleConditions').collect();
    const groups = new Map<string, Doc<'vehicleConditions'>[]>();
    for (const c of conditions) {
      const list = groups.get(c.vehicleGameId) ?? [];
      list.push(c);
      groups.set(c.vehicleGameId, list);
    }
    let duplicateGroups = 0;
    let deleted = 0;
    for (const [, rows] of groups) {
      if (rows.length <= 1) continue;
      duplicateGroups += 1;
      const sorted = [...rows].sort((a, b) => a._creationTime - b._creationTime);
      // İlk (en eski) korunur; kalanlar silinir.
      for (const extra of sorted.slice(1)) {
        if (!dryRun) await ctx.db.delete(extra._id);
        deleted += 1;
      }
    }
    return { duplicateGroups, deleted, dryRun };
  },
});

// vehicles: her gameId için kanonik satırı tut, fazlalıkları sil.
// Fazlalıkların ayrıca sildiği bir kondisyon varsa o da temizlenir; ancak
// referanslar (listings/offers/transactions/...) aynı gameId'ye baktığı için
// otomatik olarak kanonik satıra çözülür.
export const dedupeVehicles = internalMutation({
  args: { dryRun: v.optional(v.boolean()) },
  returns: v.object({
    duplicateGroups: v.number(),
    deletedVehicles: v.number(),
    keptPlayerOwned: v.number(),
    dryRun: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const dryRun = args.dryRun ?? true;
    const vehicles = await ctx.db.query('vehicles').collect();
    const groups = new Map<string, Doc<'vehicles'>[]>();
    for (const veh of vehicles) {
      const list = groups.get(veh.gameId) ?? [];
      list.push(veh);
      groups.set(veh.gameId, list);
    }
    let duplicateGroups = 0;
    let deletedVehicles = 0;
    let keptPlayerOwned = 0;
    for (const [, rows] of groups) {
      if (rows.length <= 1) continue;
      duplicateGroups += 1;
      const canonical = pickCanonicalVehicle(rows);
      if (canonical.ownerType === 'player') keptPlayerOwned += 1;
      for (const extra of rows) {
        if (extra._id === canonical._id) continue;
        if (!dryRun) await ctx.db.delete(extra._id);
        deletedVehicles += 1;
      }
    }
    return { duplicateGroups, deletedVehicles, keptPlayerOwned, dryRun };
  },
});
