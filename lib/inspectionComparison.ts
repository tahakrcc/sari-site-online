import {
  BODY_PART_IDS,
  BodyPartId,
  BodyPartStatus,
  SellerVehicleDeclaration,
} from '../types/market';

// Ekspertiz sonucu Convex'ten gevşek tiplerle (string[] / string) gelir; bu yüzden
// karşılaştırma dar VehiclePrivateCondition yerine yapısal, gevşek bir girdi kabul eder.
export type InspectionConditionInput = {
  paintedParts: string[];
  replacedParts: string[];
  damageRecord: number;
  airbagStatus: string;
  mileageVerified: boolean;
};

// Satıcının ilan beyanı ile bağımsız ekspertiz sonucunu karşılaştırır. Amaç: alıcı,
// ilanda yazılanla gerçek durum arasındaki farkı net görsün. "worse" = ekspertiz
// beyandan KÖTÜ çıktı (gizlenmiş/eksik beyan → alıcı için risk), "better" = beyandan
// iyi, "match" = birebir uyumlu, "unknown" = satıcı belirtmemiş.

export type ComparisonStatus = 'match' | 'worse' | 'better' | 'unknown';

export type ComparisonItem = {
  key: string;
  group: 'body' | 'damage' | 'airbag' | 'mileage';
  label: string;
  declared: string;
  actual: string;
  status: ComparisonStatus;
  // Kötü farklarda alıcıya sade dille ne olduğunu anlatan açıklama.
  explanation?: string;
};

export type InspectionComparison = {
  hasDeclaration: boolean;
  items: ComparisonItem[];
  differences: ComparisonItem[];
  worseCount: number;
  betterCount: number;
  matchCount: number;
};

const bodyStatusRank: Record<BodyPartStatus, number> = {
  original: 0,
  local_paint: 1,
  painted: 2,
  replaced: 3,
};

const bodyStatusLabel: Record<BodyPartStatus, string> = {
  original: 'Orijinal',
  local_paint: 'Lokal boyalı',
  painted: 'Boyalı',
  replaced: 'Değişen',
};

const bodyPartLabel: Record<BodyPartId, string> = {
  front_bumper: 'Ön tampon',
  hood: 'Kaput',
  roof: 'Tavan',
  trunk: 'Bagaj',
  rear_bumper: 'Arka tampon',
  left_front_fender: 'Sol ön çamurluk',
  right_front_fender: 'Sağ ön çamurluk',
  left_front_door: 'Sol ön kapı',
  right_front_door: 'Sağ ön kapı',
  left_rear_door: 'Sol arka kapı',
  right_rear_door: 'Sağ arka kapı',
};

const airbagRank: Record<'original' | 'repaired' | 'deployed', number> = {
  original: 0,
  repaired: 1,
  deployed: 2,
};
const airbagLabel: Record<'original' | 'deployed' | 'repaired' | 'unknown', string> = {
  original: 'Orijinal',
  deployed: 'Açılmış',
  repaired: 'Onarılmış',
  unknown: 'Belirtilmemiş',
};

const formatTry = (n: number) => `${new Intl.NumberFormat('tr-TR').format(n)} ₺`;

// Ekspertizin boyalı/değişen listelerini parça→durum haritasına çevirir (kalanlar orijinal).
function inspectionBodyStatus(condition: InspectionConditionInput, part: BodyPartId): BodyPartStatus {
  if (condition.replacedParts.includes(part)) return 'replaced';
  if (condition.paintedParts.includes(part)) return 'painted';
  return 'original';
}

// airbagStatus gevşek string gelir; bilinen değerlere daralt (aksi halde 'original').
function normalizeAirbag(status: string): 'original' | 'repaired' | 'deployed' {
  return status === 'deployed' || status === 'repaired' ? status : 'original';
}

export function compareInspection(
  declaration: SellerVehicleDeclaration | undefined,
  condition: InspectionConditionInput,
  listingMileage?: number,
): InspectionComparison {
  if (!declaration) {
    return { hasDeclaration: false, items: [], differences: [], worseCount: 0, betterCount: 0, matchCount: 0 };
  }

  const items: ComparisonItem[] = [];

  // 1) Kaporta parçaları
  for (const part of BODY_PART_IDS) {
    const declared = declaration.bodyParts[part] ?? 'original';
    const actual = inspectionBodyStatus(condition, part);
    const declaredRank = bodyStatusRank[declared];
    const actualRank = bodyStatusRank[actual];
    const status: ComparisonStatus = declaredRank === actualRank ? 'match' : actualRank > declaredRank ? 'worse' : 'better';
    items.push({
      key: `body:${part}`,
      group: 'body',
      label: bodyPartLabel[part],
      declared: bodyStatusLabel[declared],
      actual: bodyStatusLabel[actual],
      status,
      explanation:
        status === 'worse'
          ? `Satıcı "${bodyStatusLabel[declared].toLocaleLowerCase('tr-TR')}" beyan etti; ekspertiz "${bodyStatusLabel[actual].toLocaleLowerCase('tr-TR')}" buldu.`
          : undefined,
    });
  }

  // 2) Hasar kaydı
  {
    const declared = declaration.damageRecordClaim;
    const actual = condition.damageRecord;
    const status: ComparisonStatus = declared === actual ? 'match' : actual > declared ? 'worse' : 'better';
    items.push({
      key: 'damage',
      group: 'damage',
      label: 'Hasar kaydı',
      declared: declared > 0 ? formatTry(declared) : 'Kayıt yok',
      actual: actual > 0 ? formatTry(actual) : 'Kayıt yok',
      status,
      explanation:
        status === 'worse'
          ? declared > 0
            ? `Beyan edilen hasar kaydından ${formatTry(actual - declared)} daha fazlası tespit edildi.`
            : `Satıcı hasar kaydı yok dedi; ekspertiz ${formatTry(actual)} hasar kaydı buldu.`
          : undefined,
    });
  }

  // 3) Airbag
  {
    const declared = declaration.airbagClaim;
    const actual = normalizeAirbag(condition.airbagStatus);
    let status: ComparisonStatus;
    if (declared === 'unknown') status = actual === 'original' ? 'unknown' : 'unknown';
    else status = airbagRank[declared] === airbagRank[actual] ? 'match' : airbagRank[actual] > airbagRank[declared] ? 'worse' : 'better';
    items.push({
      key: 'airbag',
      group: 'airbag',
      label: 'Airbag durumu',
      declared: airbagLabel[declared],
      actual: airbagLabel[actual],
      status,
      explanation:
        status === 'worse'
          ? `Satıcı "${airbagLabel[declared].toLocaleLowerCase('tr-TR')}" beyan etti; ekspertiz "${airbagLabel[actual].toLocaleLowerCase('tr-TR')}" buldu.`
          : declared === 'unknown' && actual !== 'original'
            ? `Satıcı airbag durumunu belirtmedi; ekspertiz "${airbagLabel[actual].toLocaleLowerCase('tr-TR')}" buldu.`
            : undefined,
    });
  }

  // 4) Kilometre doğruluğu (ekspertiz ilan kilometresini doğrulayabildi mi?)
  {
    const status: ComparisonStatus = condition.mileageVerified ? 'match' : 'worse';
    items.push({
      key: 'mileage',
      group: 'mileage',
      label: 'Kilometre',
      declared: listingMileage !== undefined ? `İlan: ${new Intl.NumberFormat('tr-TR').format(listingMileage)} km` : 'İlan kilometresi',
      actual: condition.mileageVerified ? 'Doğrulandı' : 'Doğrulanamadı',
      status,
      explanation: condition.mileageVerified ? undefined : 'Ekspertiz ilan kilometresinin tutarlılığını doğrulayamadı.',
    });
  }

  const differences = items.filter((item) => item.status !== 'match');
  const worseCount = items.filter((item) => item.status === 'worse').length;
  const betterCount = items.filter((item) => item.status === 'better').length;
  const matchCount = items.filter((item) => item.status === 'match').length;

  return { hasDeclaration: true, items, differences, worseCount, betterCount, matchCount };
}
