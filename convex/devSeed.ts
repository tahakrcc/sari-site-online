import { internalMutation } from './functions';
import { v } from 'convex/values';

import { synthesizeCondition, BODY_PARTS } from './lib/inspection';
import { buildListingSearchTokens, normalizeSearchText } from '../shared/search';
import { wantedVehicleKey } from '../shared/wantedMatching';
import { dailyDuelSchedule } from '../shared/dailyDuels';
import { CATALOG_SEED } from './lib/catalogSeed';
import { catalogSearchText } from './lib/catalogSearch';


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
  { brand: 'Aurin', model: 'RS7', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 13_000_000 },
  { brand: 'BMV', model: 'M4 Cabrio', category: 'automobile', bodyType: 'Coupe', fuel: 'Benzin', price: 11_000_000 },
  { brand: 'Mersoo', model: 'G63 AMG', category: 'suv', bodyType: 'SUV', fuel: 'Benzin', price: 20_000_000 },
  { brand: 'Mersoo', model: 'SL63 AMG', category: 'automobile', bodyType: 'Coupe', fuel: 'Benzin', price: 13_000_000 },
  { brand: 'Mersoo', model: 'Maybo S680', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 28_000_000 },
  { brand: 'Volksberg', model: 'Passot', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 2_400_000 },
  { brand: 'Forde', model: 'Mustan 1969', category: 'classic', bodyType: 'Klasik', fuel: 'Benzin', price: 12_000_000 },
  { brand: 'Pejo', model: '206', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 400_000 },
  { brand: 'Pejo', model: '301', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 800_000 },
  { brand: 'Honva', model: 'CBR1000', category: 'motorcycle', bodyType: 'Sport', fuel: 'Benzin', price: 1_200_000 },
  { brand: 'Sitron', model: 'C3', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 950_000 },
  { brand: 'Skodo', model: 'Oktavo', category: 'automobile', bodyType: 'Sedan', fuel: 'Dizel', price: 1_750_000 },
  { brand: 'Volvi', model: 'S60', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 2_400_000 },
  { brand: 'Volvi', model: 'XC60', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 3_600_000 },
  { brand: 'Minor', model: 'Coopor', category: 'automobile', bodyType: 'Hatchback', fuel: 'Benzin', price: 1_900_000 },
  { brand: 'Minor', model: 'Coopor S Cabrio', category: 'automobile', bodyType: 'Cabrio', fuel: 'Benzin', price: 2_600_000 },
  { brand: 'Dacyo', model: 'Dustor', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 1_350_000 },
  { brand: 'Nisson', model: 'Kaskay', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 2_100_000 },
  { brand: 'Kya', model: 'Sportag', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 2_500_000 },
  { brand: 'Mitsuba', model: 'L200', category: 'suv', bodyType: 'Pickup', fuel: 'Dizel', price: 2_400_000 },
  { brand: 'Jipp', model: 'Wranglor', category: 'suv', bodyType: 'SUV', fuel: 'Benzin', price: 4_500_000 },
  { brand: 'Masero', model: 'Gibli', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 7_000_000 },
  { brand: 'Land Rovor', model: 'Defendor', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 7_500_000 },
  { brand: 'Range Rovor', model: 'Sport', category: 'suv', bodyType: 'SUV', fuel: 'Dizel', price: 11_000_000 },
  { brand: 'Ferroni', model: '458', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 28_000_000 },
  { brand: 'Ferroni', model: 'F8', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 45_000_000 },
  { brand: 'Lamborni', model: 'Huraco', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 42_000_000 },
  { brand: 'Lamborni', model: 'Aventor', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 65_000_000 },
  { brand: 'Bugarti', model: 'Charon', category: 'automobile', bodyType: 'Spor', fuel: 'Benzin', price: 250_000_000 },
  { brand: 'Tovas', model: 'Sahin', category: 'automobile', bodyType: 'Sedan', fuel: 'Benzin', price: 300_000 },
  { brand: 'Chevrol', model: 'Impalo 1967', category: 'classic', bodyType: 'Klasik', fuel: 'Benzin', price: 4_000_000 },
  { brand: 'Dodgo', model: 'Charjer 1970', category: 'classic', bodyType: 'Klasik', fuel: 'Benzin', price: 8_000_000 },
  { brand: 'Harvin', model: 'Road King', category: 'motorcycle', bodyType: 'Cruiser', fuel: 'Benzin', price: 1_700_000 },
];

// Katalog dışı (eski/procedural markalı) araçları — oyuncu garajı dahil — sahipliği
// koruyarak katalog modeline eşler. Böylece her aracın geçerli 3D modeli olur.
// Çalıştır: `npx convex run devSeed:normalizeToCatalog`
export const normalizeToCatalog = internalMutation({
  args: {},
  returns: v.object({ fixed: v.number() }),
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
  returns: v.object({ vehiclesDeleted: v.number(), listingsDeleted: v.number() }),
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
const MODEL_SLUGS = new Map(CATALOG_SEED.map((row) => [`${row.brand}__${row.model}`, row.model3d]));
const model3dFor = (row: Row) => MODEL_SLUGS.get(`${row.brand}__${row.model}`);

// TÜM araç/ilanları siler ve her modelden 5 farklı araç (toplam 240) üretir.
// Her ilan farklı: km, boya/hasar/değişen parça, airbag (kazalılarda patlamış),
// fiyat. Gizli durum synthesizeCondition ile gameId'den üretilir; beyan da ondan.
// Çalıştır: `npx convex run devSeed:reseedFull`
export const reseedFull = internalMutation({
  args: { perModel: v.optional(v.number()) },
  returns: v.object({ created: v.number() }),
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
        const model3d = model3dFor(row);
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
        const trim = pickTrim(rnd);
        const specifications = [
          { group: 'Motor ve Performans', label: 'Motor gücü', value: `${90 + Math.floor(rnd() * 22) * 10} hp` },
          { group: 'Durum', label: 'Genel durum', value: `%${cond.overallPercent}` },
        ];

        await ctx.db.insert('vehicles', {
          gameId, brand: row.brand, model: row.model, trim, year, mileage,
          color: COLORS[Math.floor(rnd() * COLORS.length)].v, colorName: COLORS[Math.floor(rnd() * COLORS.length)].n,
          fuel: row.fuel, transmission: rnd() < 0.7 ? 'Otomatik' : 'Manuel',
          marketValue: price, lastSalePrice: Math.round(price * 0.93), rarity: 'standard',
          category: row.category, categoryLabel, bodyType: row.bodyType, usageLabel, specifications,
          model3d,
          ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
          ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: price }],
          searchText: normalizeSearchText(`${row.brand} ${row.model} ${trim} ${year}`),
          wantedMatchKey: wantedVehicleKey(row.brand, row.model),
          createdAt: now,
        });
        await ctx.db.insert('vehicleConditions', { vehicleGameId: gameId, ...cond });
        const location = CITIES[Math.floor(rnd() * CITIES.length)];
        const lGameId = `system-${gameId.toLowerCase()}`;
        const searchTokens = buildListingSearchTokens([
          lGameId, gameId, row.brand, row.model, 'Standart', year, mileage, row.fuel,
          'Otomatik', categoryLabel, row.bodyType, location, 'Sistem Pazarı',
        ]);
        await ctx.db.insert('listings', {
          gameId: lGameId, vehicleGameId: gameId, brand: row.brand, model: row.model,
          trim: 'Standart', year, mileage, price, location,
          sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
          status: 'active', featured: rnd() < 0.12, fuel: row.fuel, transmission: 'Otomatik',
          color: COLORS[Math.floor(rnd() * COLORS.length)].v, category: row.category, categoryLabel,
          bodyType: row.bodyType, model3d, usageLabel, description, rarity: 'standard',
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
  motorcycle: 'Motosiklet', marine: 'Deniz Araçları', atv: 'ATV', utv: 'UTV', caravan: 'Karavan', classic: 'Klasik Araçlar',
};
const COLORS = [{ v: 'graphite', n: 'Grafit Gri' }, { v: 'blue', n: 'Gece Mavisi' }, { v: 'white', n: 'İnci Beyazı' }, { v: 'red', n: 'Bordo' }, { v: 'green', n: 'Orman Yeşili' }];

// Sistem araç/ilanlarını temizleyip 48 katalog modelinden yeniden doldurur.
// Çalıştır: `npx convex run devSeed:reseedShowroom`
export const reseedShowroom = internalMutation({
  args: {},
  returns: v.object({ created: v.number() }),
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
      const model3d = model3dFor(row);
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
        model3d,
        ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı',
        ownershipHistory: [{ id: `own-${gameId}`, ownerType: 'system', ownerId: 'system-market', ownerName: 'Sistem Pazarı', acquiredAt: now, acquiredPrice: row.price }],
        searchText: normalizeSearchText(`${row.brand} ${row.model} Standart ${year}`),
        wantedMatchKey: wantedVehicleKey(row.brand, row.model),
        createdAt: now,
      });
      await ctx.db.insert('vehicleConditions', {
        vehicleGameId: gameId,
        ...synthesizeCondition({ gameId, rarity: 'standard', mileage }),
      });
      const location = CITIES[i % CITIES.length];
      const lGameId = `system-${gameId.toLowerCase()}`;
      const searchTokens = buildListingSearchTokens([
        lGameId, gameId, row.brand, row.model, 'Standart', year, mileage, row.fuel,
        'Otomatik', color.v, categoryLabel, row.bodyType, location, 'Sistem Pazarı',
      ]);
      await ctx.db.insert('listings', {
        gameId: lGameId, vehicleGameId: gameId, brand: row.brand, model: row.model,
        trim: 'Standart', year, mileage, price: row.price, location,
        sellerType: 'system', sellerId: 'system-market', sellerName: 'Sistem Pazarı', sellerRating: 5,
        status: 'active', featured: i % 7 === 0, fuel: row.fuel, transmission: 'Otomatik', color: color.v,
        category: row.category, categoryLabel, bodyType: row.bodyType, model3d, usageLabel,
        postedAtLabel: 'Şimdi', publishedAt: now - i * 60_000,
        searchTokens,
      });
      created += 1;
    }
    return { created };
  },
});

// Yerel/sunum önizlemesi: bugünün düello ekranını gerçek kullanıcı verisine
// dokunmadan doldurur. Aynı gün yeniden çalıştırıldığında önce kendi ürettiği
// kayıtları temizlediği için kartlar çoğalmaz.
export const seedDailyDuelPreview = internalMutation({
  args: { username: v.string() },
  handler: async (ctx, args) => {
    const player = await ctx.db.query('players')
      .withIndex('by_username', (q) => q.eq('username', args.username))
      .unique();
    if (!player) throw new Error(`Oyuncu bulunamadı: ${args.username}`);

    const schedule = dailyDuelSchedule(Date.now());
    const existingEntry = await ctx.db.query('dailyDuelEntries')
      .withIndex('by_day_player', (q) => q.eq('dayKey', schedule.dayKey).eq('playerId', player._id))
      .unique();
    if (!existingEntry) throw new Error('Önce düello aracını seçmelisin.');

    const selectedVehicle = await ctx.db.query('vehicles')
      .withIndex('by_gameId', (q) => q.eq('gameId', existingEntry.vehicleGameId))
      .unique();
    if (!selectedVehicle) throw new Error('Seçili düello aracı bulunamadı.');

    const players = (await ctx.db.query('players').take(100))
      .filter((candidate) => candidate._id !== player._id && candidate.accountStatus !== 'deleted');
    if (players.length < 2) throw new Error('Önizleme için en az iki rakip oyuncu gerekli.');

    const vehicles = (await ctx.db.query('vehicles').take(200))
      .filter((vehicle) => !vehicle.deletionArchiveState && !vehicle.availability?.partsOnly);
    if (vehicles.length < 15) throw new Error('Önizleme için yeterli araç bulunamadı.');

    const vehicleSnapshot = (vehicle: typeof selectedVehicle) => ({
      gameId: vehicle.gameId,
      brand: vehicle.brand,
      model: vehicle.model,
      trim: vehicle.trim,
      year: vehicle.year,
      mileage: vehicle.mileage,
      marketValue: vehicle.marketValue,
      category: vehicle.category ?? vehicle.bodyType ?? 'vehicle',
    });
    const brandKey = (brand: string) => brand.trim().normalize('NFKC').toLocaleLowerCase('tr-TR');
    const differentBrandVehicle = (vehicle: typeof selectedVehicle, startAt = 0) => {
      for (let offset = 0; offset < vehicles.length; offset += 1) {
        const candidate = vehicles[(startAt + offset) % vehicles.length];
        if (brandKey(candidate.brand) !== brandKey(vehicle.brand)) return candidate;
      }
      throw new Error('Önizleme için farklı markalarda en az iki araç gerekli.');
    };

    const existingMatches = await ctx.db.query('dailyDuelMatches')
      .withIndex('by_day_status', (q) => q.eq('dayKey', schedule.dayKey).eq('status', 'open'))
      .take(100);
    for (const match of existingMatches) {
      if (match.pairKey.startsWith('preview:')) await ctx.db.delete(match._id);
    }

    if (existingEntry.matchId) {
      const previousOwnMatch = await ctx.db.get(existingEntry.matchId);
      if (previousOwnMatch?.pairKey.startsWith('preview:')) await ctx.db.delete(previousOwnMatch._id);
    }

    const now = Date.now();
    const closesAt = Math.max(schedule.closesAt, now + 6 * 60 * 60 * 1_000);
    const ownOpponent = players[0];
    const ownOpponentVehicle = vehicles.find((vehicle) => vehicle.ownerId === ownOpponent._id && brandKey(vehicle.brand) !== brandKey(selectedVehicle.brand))
      ?? differentBrandVehicle(selectedVehicle);
    const ownMatchId = await ctx.db.insert('dailyDuelMatches', {
      dayKey: schedule.dayKey,
      pairKey: `preview:own:${player._id}:${ownOpponent._id}`,
      playerAId: player._id,
      playerBId: ownOpponent._id,
      vehicleA: vehicleSnapshot(selectedVehicle),
      vehicleB: vehicleSnapshot(ownOpponentVehicle),
      voteCountA: 0,
      voteCountB: 0,
      status: 'open',
      closesAt,
      createdAt: now,
    });
    await ctx.db.patch(existingEntry._id, { status: 'matched', matchId: ownMatchId });

    const feedMatchIds = [];
    for (let index = 0; index < 7; index += 1) {
      const first = vehicles[(index * 2 + 1) % vehicles.length];
      const second = differentBrandVehicle(first, index * 2 + 2);
      const playerA = players[index % players.length];
      const playerB = players[(index + 1) % players.length];
      feedMatchIds.push(await ctx.db.insert('dailyDuelMatches', {
        dayKey: schedule.dayKey,
        pairKey: `preview:feed:${schedule.dayKey}:${index}`,
        playerAId: playerA._id,
        playerBId: playerB._id,
        vehicleA: vehicleSnapshot(first),
        vehicleB: vehicleSnapshot(second),
        voteCountA: index % 3,
        voteCountB: (index + 1) % 3,
        status: 'open',
        closesAt,
        createdAt: now + index,
      }));
    }

    return { dayKey: schedule.dayKey, ownMatchId, feedMatchIds, totalMatches: 8 };
  },
});

export const importCatalog = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let added = 0;
    for (const s of CATALOG_SEED) {
      const existing = await ctx.db.query('vehicleCatalog').withIndex('by_model3d', q => q.eq('model3d', s.model3d)).first();
      if (existing) continue;
      await ctx.db.insert('vehicleCatalog', {
        brand: s.brand,
        model: s.model,
        normalizedKey: s.brand.toLowerCase() + '_' + s.model.toLowerCase(),
        searchText: catalogSearchText(s.brand, s.model),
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

// Üretimdeki katalog fotoğraflarının yerel geliştirme kopyalarını modele bağlar
// ve fotoğraflı modellerden kategori dengeli bir vitrin hazırlar. Belge üretmez;
// mevcut katalog/araç/ilanları idempotent biçimde yamalar.
export const syncShowroomPresentation = internalMutation({
  args: {
    models: v.array(v.object({
      brand: v.string(),
      model: v.string(),
      storageIds: v.array(v.id('_storage')),
    })),
    removeStorageIds: v.optional(v.array(v.id('_storage'))),
  },
  returns: v.object({ catalogsUpdated: v.number(), vehiclesUpdated: v.number(), listingsUpdated: v.number(), promoted: v.number(), removedFiles: v.number() }),
  handler: async (ctx, { models, removeStorageIds = [] }) => {
    const slugByModel = new Map(CATALOG_SEED.map((row) => [`${row.brand}__${row.model}`, row.model3d]));
    const photosByModel = new Map(models.map((row) => [`${row.brand}__${row.model}`, row.storageIds.slice(0, 4)]));
    const obsolete = new Set(removeStorageIds.map(String));

    let catalogsUpdated = 0;
    for (const catalog of await ctx.db.query('vehicleCatalog').collect()) {
      const imported = photosByModel.get(`${catalog.brand}__${catalog.model}`);
      const nextPhotos = imported ?? (catalog.photos ?? []).filter((id) => !obsolete.has(String(id)));
      if (nextPhotos.length !== (catalog.photos?.length ?? 0) || nextPhotos.some((id, index) => id !== catalog.photos?.[index])) {
        await ctx.db.patch(catalog._id, { photos: nextPhotos });
        catalogsUpdated += 1;
      }
    }

    let vehiclesUpdated = 0;
    for (const vehicle of await ctx.db.query('vehicles').collect()) {
      if (vehicle.ownerType !== 'system') continue;
      const model3d = slugByModel.get(`${vehicle.brand}__${vehicle.model}`);
      if (model3d && vehicle.model3d !== model3d) {
        await ctx.db.patch(vehicle._id, { model3d });
        vehiclesUpdated += 1;
      }
    }

    const promotedCategories = new Set<string>();
    const promotionUntil = Date.now() + 14 * 24 * 60 * 60 * 1000;
    let listingsUpdated = 0;
    let promoted = 0;
    const listings = await ctx.db.query('listings').collect();
    for (const listing of listings.sort((a, b) => b.publishedAt - a.publishedAt)) {
      if (listing.sellerType !== 'system') continue;
      const model3d = slugByModel.get(`${listing.brand}__${listing.model}`);
      const hasPhotos = photosByModel.has(`${listing.brand}__${listing.model}`);
      const category = listing.category ?? 'automobile';
      const shouldPromote = listing.status === 'active' && hasPhotos && !promotedCategories.has(category);
      if (shouldPromote) promotedCategories.add(category);
      await ctx.db.patch(listing._id, {
        ...(model3d ? { model3d } : {}),
        featured: shouldPromote,
        featuredUntil: shouldPromote ? promotionUntil : undefined,
      });
      listingsUpdated += 1;
      if (shouldPromote) promoted += 1;
    }

    let removedFiles = 0;
    for (const storageId of removeStorageIds) {
      await ctx.storage.delete(storageId).catch(() => undefined);
      removedFiles += 1;
    }

    return { catalogsUpdated, vehiclesUpdated, listingsUpdated, promoted, removedFiles };
  },
});
