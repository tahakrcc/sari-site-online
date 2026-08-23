import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
import { synthesizeCondition, BODY_PARTS } from './lib/inspection';


// Katalogdaki 48 model (glb'si olanlar). brand/model istemcideki vehicleModelSlug ile
// eşleşir; detay ekranı 3D'yi buradan çözer. Convex `@/data` alias'ını import edemediği
// için katalog burada özet biçimde yinelenir.
type Row = { brand: string; model: string; category: string; bodyType: string; fuel: string; price: number };
const MODELS: Row[] = [
  { brand: 'Aurin', model: 'A4', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 2_950_000 },
  { brand: 'Aurin', model: 'Q5', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 4_100_000 },
  { brand: 'BMV', model: '3.20i', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 3_050_000 },
  { brand: 'BMV', model: '5.20i', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 4_050_000 },
  { brand: 'Mersoo', model: 'A', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 2_150_000 },
  { brand: 'Mersoo', model: 'E', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 4_300_000 },
  { brand: 'Volksberg', model: 'Golv', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_650_000 },
  { brand: 'Volksberg', model: 'Tigan', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 2_750_000 },
  { brand: 'Renoo', model: 'Klio', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_150_000 },
  { brand: 'Renoo', model: 'Megan', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 1_650_000 },
  { brand: 'Forde', model: 'Fiesto', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_050_000 },
  { brand: 'Forde', model: 'Fokus', category: 'automobile', bodyType: 'Hatchback', fuel: 'Dizel', price: 1_450_000 },
  { brand: 'Opal', model: 'Korsa', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_050_000 },
  { brand: 'Opal', model: 'Astro', category: 'automobile', bodyType: 'Hatchback', fuel: 'Dizel', price: 1_450_000 },
  { brand: 'Toyoda', model: 'Korolo', category: 'automobile', bodyType: 'Sedan', fuel: 'Hibrit', price: 1_650_000 },
  { brand: 'Toyoda', model: 'Hilox', category: 'suv', bodyType: 'Pickup', fuel: 'Dizel', price: 2_950_000 },
  { brand: 'Hyundo', model: 'i20', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_100_000 },
  { brand: 'Hyundo', model: 'Aksen', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 1_250_000 },
  { brand: 'Hyundo', model: 'Tukson', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 2_550_000 },
  { brand: 'Pejo', model: '3008', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 2_650_000 },
  { brand: 'Honva', model: 'Civik', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 1_950_000 },
  { brand: 'Honva', model: 'CR-B', category: 'suv', bodyType: 'SUV', fuel: 'Hibrit', price: 2_850_000 },
  { brand: 'Fiot', model: 'Egeo', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 1_050_000 },
  { brand: 'Fiot', model: 'Pando', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 700_000 },
  { brand: 'Tesva', model: 'Modul 3', category: 'electric', bodyType: 'Elektrikli Sedan', fuel: 'Elektrik', price: 2_550_000 },
  { brand: 'Tesva', model: 'Modul Y', category: 'electric', bodyType: 'Elektrikli SUV', fuel: 'Elektrik', price: 2_950_000 },
  { brand: 'Tugg', model: 'T10Ş', category: 'electric', bodyType: 'Elektrikli SUV', fuel: 'Elektrik', price: 1_950_000 },
  { brand: 'Tugg', model: 'T10F', category: 'electric', bodyType: 'Elektrikli Sedan', fuel: 'Elektrik', price: 2_050_000 },
  { brand: 'Yamaho', model: 'MT-07', category: 'motorcycle', bodyType: 'Naked', fuel: 'Benzin', price: 420_000 },
  { brand: 'Yamaho', model: 'R25', category: 'motorcycle', bodyType: 'Sport', fuel: 'Benzin', price: 380_000 },
  { brand: 'Kawasoo', model: 'Ninjo 400', category: 'motorcycle', bodyType: 'Sport', fuel: 'Benzin', price: 480_000 },
  { brand: 'Kawasoo', model: 'Z900', category: 'motorcycle', bodyType: 'Naked', fuel: 'Benzin', price: 720_000 },
  { brand: 'Suzuko', model: 'GSŞ-R 750', category: 'motorcycle', bodyType: 'Sport', fuel: 'Benzin', price: 650_000 },
  { brand: 'Suzuko', model: 'V-Ström 650', category: 'motorcycle', bodyType: 'Touring', fuel: 'Benzin', price: 720_000 },
  { brand: 'Benetto', model: 'Antaros 7', category: 'marine', bodyType: 'Day Cruiser', fuel: 'Dizel', price: 4_500_000 },
  { brand: 'Azimo', model: '42', category: 'marine', bodyType: 'Motoryat', fuel: 'Dizel', price: 22_000_000 },
  { brand: 'Zodyo', model: 'Medlayn 6', category: 'marine', bodyType: 'RIB', fuel: 'Benzin', price: 1_400_000 },
  { brand: 'Polariz', model: 'Sportsmon 570', category: 'atv', bodyType: 'Arazi ATV', fuel: 'Benzin', price: 480_000 },
  { brand: 'Polariz', model: 'Sportsmon 1000', category: 'atv', bodyType: 'Arazi ATV', fuel: 'Benzin', price: 850_000 },
  { brand: 'Polariz', model: 'RŞR 1000', category: 'utv', bodyType: 'Sport UTV', fuel: 'Benzin', price: 1_450_000 },
  { brand: 'Kan-Am', model: 'Outlandör 650', category: 'atv', bodyType: 'Arazi ATV', fuel: 'Benzin', price: 720_000 },
  { brand: 'Kan-Am', model: 'Maverik X3', category: 'utv', bodyType: 'Sport UTV', fuel: 'Benzin', price: 1_850_000 },
  { brand: 'SF Moto', model: 'CForce 625', category: 'atv', bodyType: 'Arazi ATV', fuel: 'Benzin', price: 420_000 },
  { brand: 'SF Moto', model: 'UForce 1000', category: 'utv', bodyType: 'İş UTV', fuel: 'Benzin', price: 950_000 },
  { brand: 'Adrio', model: 'Matriks 670', category: 'caravan', bodyType: 'Motokaravan', fuel: 'Dizel', price: 4_600_000 },
  { brand: 'Adrio', model: 'Alteo 472', category: 'caravan', bodyType: 'Çekme Karavan', fuel: 'Dizel', price: 1_450_000 },
  { brand: 'Haymer', model: 'B-Klas 580', category: 'caravan', bodyType: 'Motokaravan', fuel: 'Dizel', price: 6_800_000 },
  { brand: 'Knauz', model: 'Boks 540', category: 'caravan', bodyType: 'Motokaravan', fuel: 'Dizel', price: 4_200_000 },
];

// Katalog dışı (eski/procedural markalı) araçları — oyuncu garajı dahil — sahipliği
// koruyarak katalog modeline eşler. Böylece her aracın geçerli 3D modeli olur.
// Çalıştır: `npx convex run devSeed:normalizeToCatalog`
export const normalizeToCatalog = internalMutation({
  args: {},
  handler: async (ctx) => {
    const valid = new Set(MODELS.map((m) => `${m.brand}__${m.model}`));
    const byCat: Record<string, Row[]> = {};
    for (const m of MODELS) (byCat[m.category] ??= []).push(m);
    const pickFor = (category: string, seed: number): Row => {
      const pool = byCat[category] ?? MODELS;
      return pool[seed % pool.length];
    };

    let fixed = 0;
    const remap = new Map<string, Row>();
    const vehicles = await ctx.db.query('vehicles').collect();
    for (let i = 0; i < vehicles.length; i += 1) {
      const v = vehicles[i];
      if (valid.has(`${v.brand}__${v.model}`)) continue;
      const pick = pickFor((v.category as string) ?? 'automobile', i);
      remap.set(v.gameId, pick);
      await ctx.db.patch(v._id, {
        brand: pick.brand, model: pick.model, bodyType: pick.bodyType,
        category: pick.category, categoryLabel: CATEGORY_LABEL[pick.category] ?? v.categoryLabel,
      });
      fixed += 1;
    }
    for (const l of await ctx.db.query('listings').collect()) {
      const pick = remap.get(l.vehicleGameId);
      if (!pick) continue;
      await ctx.db.patch(l._id, {
        brand: pick.brand, model: pick.model, bodyType: pick.bodyType,
        category: pick.category, categoryLabel: CATEGORY_LABEL[pick.category] ?? l.categoryLabel,
      });
    }
    return { fixed };
  },
});

// 3D modeli OLMAYAN (katalog dışı) tüm araç + ilanları siler. Bağlı ekspertiz
// ve favori/izleme kayıtları da temizlenir ki kırık referans kalmasın.
// Çalıştır: `npx convex run devSeed:deleteNon3D`
export const deleteNon3D = internalMutation({
  args: {},
  handler: async (ctx) => {
    const valid = new Set(MODELS.map((m) => `${m.brand}__${m.model}`));

    const removedVehicleIds = new Set<string>();
    let vehiclesDeleted = 0;
    for (const v of await ctx.db.query('vehicles').collect()) {
      if (valid.has(`${v.brand}__${v.model}`)) continue;
      removedVehicleIds.add(v.gameId);
      await ctx.db.delete(v._id);
      vehiclesDeleted += 1;
    }

    let listingsDeleted = 0;
    for (const l of await ctx.db.query('listings').collect()) {
      const invalidByModel = !valid.has(`${l.brand}__${l.model}`);
      const orphan = removedVehicleIds.has(l.vehicleGameId);
      if (invalidByModel || orphan) {
        await ctx.db.delete(l._id);
        listingsDeleted += 1;
      }
    }

    // Bağlı kayıtları temizle (kırık referans kalmasın).
    for (const c of await ctx.db.query('vehicleConditions').collect()) {
      if (removedVehicleIds.has(c.vehicleGameId)) await ctx.db.delete(c._id);
    }
    for (const f of await ctx.db.query('favorites').collect()) {
      if (removedVehicleIds.has(f.vehicleGameId)) await ctx.db.delete(f._id);
    }

    return { vehiclesDeleted, listingsDeleted };
  },
});

const CITIES = ['İstanbul, Kadıköy', 'Ankara, Çankaya', 'İzmir, Bornova', 'Bursa, Nilüfer', 'Antalya, Muratpaşa', 'Muğla, Bodrum'];

// TÜM araç/ilanları siler ve her modelden 5 farklı araç (toplam 240) üretir.
// Her ilan farklı: km, boya/hasar/değişen parça, airbag (kazalılarda patlamış),
// fiyat. Gizli durum synthesizeCondition ile gameId'den üretilir; beyan da ondan.
// Çalıştır: `npx convex run devSeed:reseedFull`
export const reseedFull = internalMutation({
  args: { perModel: v.optional(v.number()) },
  handler: async (ctx, { perModel }) => {
    const N = Math.max(1, Math.min(10, perModel ?? 5));

    // 1) Temiz sayfa — tüm araç/ilan/durum/favori kayıtlarını sil.
    for (const t of ['listings', 'vehicles', 'vehicleConditions', 'favorites'] as const) {
      for (const row of await ctx.db.query(t).collect()) await ctx.db.delete(row._id);
    }

    // 5 varyant için km katmanları (düşükten yükseğe) — biri temiz, biri hurda gibi.
    const KM_TIERS = [8_000, 42_000, 85_000, 135_000, 190_000];
    let rndState = 123456789;
    const rnd = () => { rndState ^= rndState << 13; rndState ^= rndState >>> 17; rndState ^= rndState << 5; rndState >>>= 0; return rndState / 0xffffffff; };
    const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0').slice(-4);
    const used = new Set<string>();
    const newId = () => { let id = ''; do { id = `SSO-${hex(Math.floor(rnd() * 0xffff))}-${hex(Math.floor(rnd() * 0xffff))}`; } while (used.has(id)); used.add(id); return id; };

    const now = Date.now();
    let created = 0;

    for (let mi = 0; mi < MODELS.length; mi += 1) {
      const row = MODELS[mi];
      const categoryLabel = CATEGORY_LABEL[row.category] ?? 'Vasıta';
      const isRoad = ['automobile', 'suv', 'electric'].includes(row.category);

      for (let vi = 0; vi < N; vi += 1) {
        const gameId = newId();
        // km: karayolu araçlarında katman + gürültü; motor/deniz/atv daha düşük.
        const base = isRoad ? KM_TIERS[vi % KM_TIERS.length] : Math.round((KM_TIERS[vi % KM_TIERS.length] / 4));
        const mileage = Math.max(0, Math.round((base + (rnd() - 0.5) * 20_000) / 500) * 500);
        const year = Math.max(2015, Math.min(2025, 2025 - Math.floor(mileage / 24_000)));

        // Gerçekçi gizli durum (boya/değişen/hasar/airbag) gameId+km'den.
        const cond = synthesizeCondition({ gameId, rarity: 'standard', mileage });

        // Fiyat: taban × durum × km düşüşü.
        const conditionFactor = 0.55 + 0.45 * (cond.overallPercent / 100);
        const kmFactor = 1 - Math.min(0.32, mileage / 650_000);
        const price = Math.max(120_000, Math.round((row.price * conditionFactor * kmFactor) / 5_000) * 5_000);

        // Beyan: gizli durumdan türet (boyalı/değişen parçalar, hasar kaydı, airbag).
        const bodyParts: Record<string, string> = {};
        if (isRoad || row.category === 'commercial') {
          for (const p of BODY_PARTS) bodyParts[p] = 'original';
          for (const p of cond.paintedParts) bodyParts[p] = rnd() < 0.3 ? 'local_paint' : 'painted';
          for (const p of cond.replacedParts) bodyParts[p] = 'replaced';
        }
        const heavy = cond.damageRecord >= 100_000;
        const description = heavy
          ? `${row.brand} ${row.model} — ağır hasar kayıtlı, ${cond.airbagStatus === 'deployed' ? 'airbag açılmış, ' : ''}uygun fiyat. Beyan ilanda açıktır.`
          : cond.paintedParts.length || cond.replacedParts.length
            ? `${row.brand} ${row.model} — bazı parçalarda boya/işlem mevcut, bakımlı. Beyan eksiksizdir.`
            : `${row.brand} ${row.model} — hasarsız, boyasız, tam bakımlı. Değişensiz orijinal.`;
        const declaration = {
          bodyParts,
          damageRecordClaim: cond.damageRecord,
          airbagClaim: cond.airbagStatus, // original | repaired | deployed
          description,
        };

        const usageLabel = `${mileage.toLocaleString('tr-TR')} km`;
        const specifications = [
          { group: 'Motor ve Performans', label: 'Motor gücü', value: `${90 + Math.floor(rnd() * 22) * 10} hp` },
          { group: 'Durum', label: 'Genel durum', value: `%${cond.overallPercent}` },
        ];

        await ctx.db.insert('vehicles', {
          gameId, brand: row.brand, model: row.model, trim: pickTrim(rnd), year, mileage,
          color: COLORS[Math.floor(rnd() * COLORS.length)].v, colorName: COLORS[Math.floor(rnd() * COLORS.length)].n,
          fuel: row.fuel, transmission: rnd() < 0.7 ? 'Otomatik' : 'Manuel',
          marketValue: price, lastSalePrice: Math.round(price * 0.93), rarity: 'standard',
          category: row.category, categoryLabel, bodyType: row.bodyType, usageLabel, specifications,
          ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
          ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: price }],
          createdAt: now,
        });
        await ctx.db.insert('vehicleConditions', { vehicleGameId: gameId, ...cond });
        const location = CITIES[Math.floor(rnd() * CITIES.length)];
        const lGameId = `system-${gameId.toLowerCase()}`;
        const searchTokens = `${row.brand} ${row.model} Standart ${categoryLabel} ${location} ${lGameId}`.toLowerCase();
        await ctx.db.insert('listings', {
          gameId: lGameId, vehicleGameId: gameId, brand: row.brand, model: row.model,
          trim: 'Standart', year, mileage, price, location,
          sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
          status: 'active', featured: rnd() < 0.12, fuel: row.fuel, transmission: 'Otomatik',
          color: COLORS[Math.floor(rnd() * COLORS.length)].v, category: row.category, categoryLabel,
          bodyType: row.bodyType, usageLabel, description, rarity: 'standard',
          sellerDeclaration: declaration,
          postedAtLabel: 'Şimdi', publishedAt: now - created * 30_000,
          searchTokens,
        });
        created += 1;
      }
    }
    return { created };
  },
});

function pickTrim(rnd: () => number): string {
  const trims = ['Standart', 'Comfort', 'Elite', 'Sport', 'Prime'];
  return trims[Math.floor(rnd() * trims.length)];
}
const CATEGORY_LABEL: Record<string, string> = {
  automobile: 'Otomobil', suv: 'Arazi, SUV & Pickup', electric: 'Elektrikli Araçlar',
  motorcycle: 'Motosiklet', marine: 'Deniz Araçları', atv: 'ATV', utv: 'UTV', caravan: 'Karavan',
};
const COLORS = [{ v: 'graphite', n: 'Grafit Gri' }, { v: 'blue', n: 'Gece Mavisi' }, { v: 'white', n: 'İnci Beyazı' }, { v: 'red', n: 'Bordo' }, { v: 'green', n: 'Orman Yeşili' }];

// Sistem araç/ilanlarını temizleyip 48 katalog modelinden yeniden doldurur.
// Çalıştır: `npx convex run devSeed:reseedShowroom`
export const reseedShowroom = internalMutation({
  args: {},
  handler: async (ctx) => {
    // Eski sistem verisini temizle (oyuncuya ait araçlara dokunma).
    for (const l of await ctx.db.query('listings').collect()) {
      if (l.sellerType === 'system') await ctx.db.delete(l._id);
    }
    const removedVehicleIds = new Set<string>();
    for (const v of await ctx.db.query('vehicles').collect()) {
      if (v.ownerType === 'system') { removedVehicleIds.add(v.gameId); await ctx.db.delete(v._id); }
    }
    for (const c of await ctx.db.query('vehicleConditions').collect()) {
      if (removedVehicleIds.has(c.vehicleGameId)) await ctx.db.delete(c._id);
    }

    const now = Date.now();
    let created = 0;
    for (let i = 0; i < MODELS.length; i += 1) {
      const row = MODELS[i];
      const color = COLORS[i % COLORS.length];
      const categoryLabel = CATEGORY_LABEL[row.category] ?? 'Vasıta';
      const year = 2018 + (i % 8);
      const mileage = row.category === 'marine' || row.category === 'caravan' ? 1_000 * (i % 30) : 5_000 + (i % 25) * 6_000;
      const gameId = `SSO-SHOW-${String(1000 + i)}`;
      const usageLabel = `${mileage.toLocaleString('tr-TR')} km`;
      const specifications = [{ group: 'Motor ve Performans', label: 'Motor gücü', value: `${90 + (i % 25) * 10} hp` }];

      await ctx.db.insert('vehicles', {
        gameId, brand: row.brand, model: row.model, trim: 'Standart', year, mileage,
        color: color.v, colorName: color.n, fuel: row.fuel, transmission: 'Otomatik',
        marketValue: row.price, lastSalePrice: Math.round(row.price * 0.94), rarity: 'standard',
        category: row.category, categoryLabel, bodyType: row.bodyType, usageLabel, specifications,
        ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
        ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: row.price }],
        createdAt: now,
      });
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: gameId,
        ...synthesizeCondition({ gameId, rarity: 'standard', mileage }),
      });
      const location = CITIES[i % CITIES.length];
      const lGameId = `system-${gameId.toLowerCase()}`;
      const searchTokens = `${row.brand} ${row.model} Standart ${categoryLabel} ${location} ${lGameId}`.toLowerCase();
      await ctx.db.insert('listings', {
        gameId: lGameId, vehicleGameId: gameId, brand: row.brand, model: row.model,
        trim: 'Standart', year, mileage, price: row.price, location,
        sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
        status: 'active', featured: i % 7 === 0, fuel: row.fuel, transmission: 'Otomatik', color: color.v,
        category: row.category, categoryLabel, bodyType: row.bodyType, usageLabel,
        postedAtLabel: 'Şimdi', publishedAt: now - i * 60_000,
        searchTokens,
      });
      created += 1;
    }
    return { created };
  },
});

import { CATALOG_SEED } from "./lib/catalogSeed";
export const importCatalog = internalMutation({
  args: {},
  handler: async (ctx) => {
    let added = 0;
    for (const s of CATALOG_SEED) {
      const existing = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', s.model3d)).first();
      if (existing) continue;
      await ctx.db.insert('vehicleCatalog', {
        brand: s.brand,
        model: s.model,
        normalizedKey: s.brand.toLowerCase() + '_' + s.model.toLowerCase(),
        model3d: s.model3d,
        category: s.category,
        bodyType: s.bodyType,
        defaultFuel: s.defaultFuel,
        defaultTransmission: s.defaultTransmission,
        baseMarketValue: s.baseMarketValue,
        createdAt: Date.now(),
      });
      added++;
    }
    return added;
  }
});
