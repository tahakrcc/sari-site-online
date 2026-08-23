export type AccidentSeverity = 'light' | 'medium' | 'heavy' | 'total_loss';
export type DamageClass = 'none' | AccidentSeverity;
export type RepairOutcome = 'local_paint' | 'painted' | 'replaced';

export const bodyPartLabels: Record<string, string> = {
  ...CAR_PART_LABELS,
  ...Object.fromEntries(Object.values(VEHICLE_PART_CATALOGS).flat()),
};

const severityRanges: Record<AccidentSeverity, readonly [number, number]> = {
  light: [12, 30],
  medium: [35, 65],
  heavy: [66, 88],
  total_loss: [82, 100],
};

const damageClassRank: Record<DamageClass, number> = {
  none: 0,
  light: 1,
  medium: 2,
  heavy: 3,
  total_loss: 4,
};

export function maxDamageClass(current: DamageClass | undefined, incoming: DamageClass): DamageClass {
  const normalizedCurrent = current ?? 'none';
  return damageClassRank[incoming] > damageClassRank[normalizedCurrent] ? incoming : normalizedCurrent;
}

// damageClass eklenmeden önce "heavy" hem ağır hasar hem pert için kullanılıyordu.
// Eski kayıtları parça sayısı ve tamir/piyasa oranıyla geriye uyumlu sınıflandırırız.
export function inferDamageClass(args: {
  storedClass?: DamageClass;
  latestAccidentSeverity?: AccidentSeverity;
  damagedPartCount: number;
  repairCost: number;
  marketValue: number;
}): DamageClass {
  if (args.damagedPartCount === 0) return 'none';
  if (args.storedClass && args.storedClass !== 'none') return args.storedClass;

  const repairRatio = args.marketValue > 0 ? args.repairCost / args.marketValue : 0;
  if (args.latestAccidentSeverity === 'total_loss') return 'total_loss';
  if (args.latestAccidentSeverity === 'heavy') {
    return args.damagedPartCount >= 8 || repairRatio >= 0.7 ? 'total_loss' : 'heavy';
  }
  if (args.latestAccidentSeverity === 'medium') return 'medium';
  if (args.latestAccidentSeverity === 'light') return 'light';
  if (args.damagedPartCount >= 8 || repairRatio >= 0.7) return 'total_loss';
  if (args.damagedPartCount >= 5 || repairRatio >= 0.4) return 'heavy';
  if (args.damagedPartCount >= 2 || repairRatio >= 0.1) return 'medium';
  return 'light';
}

function clampSeverity(value: number) {
  return Math.max(0, Math.min(100, Math.round(value)));
}

function stableVariation(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 11;
}

export function totalLossRepairChance(damagedPartCount: number) {
  if (damagedPartCount <= 4) return 55;
  if (damagedPartCount <= 7) return 35;
  return 15;
}

// Sunucu işlemi yeniden çalışsa veya sayfa yenilense de aynı hasar için sonuç değişmez.
export function deterministicRepairRoll(vehicleGameId: string, damageVersion: number) {
  let hash = 2166136261;
  const value = `${vehicleGameId}:repair:${damageVersion}`;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 100;
}

export function randomPartDamageSeverity(
  accidentSeverity: AccidentSeverity,
  randomInt: (min: number, max: number) => number,
) {
  const [min, max] = severityRanges[accidentSeverity];
  return randomInt(min, max);
}

// Aynı parça yeniden darbe alırsa hasar birikir; sonuç hiçbir zaman hafiflemez.
export function accumulatePartDamage(previous: number | undefined, incoming: number) {
  if (!previous) return clampSeverity(incoming);
  return clampSeverity(previous + incoming * 0.6);
}

export function repairOutcomeForSeverity(severity: number): RepairOutcome {
  if (severity <= 30) return 'local_paint';
  if (severity <= 65) return 'painted';
  return 'replaced';
}

// Eski hasarlı kayıtlarda parça puanı bulunmaz. Parça sayısı ve tamir bedelinden
// kazanın yaklaşık büyüklüğünü çıkarıp her parça için kararlı bir puan üretiriz.
export function inferLegacyPartDamage(args: {
  vehicleGameId: string;
  part: string;
  damagedPartCount: number;
  repairCost: number;
  marketValue: number;
}) {
  const repairRatio = args.marketValue > 0 ? args.repairCost / args.marketValue : 0;
  const accidentSeverity: AccidentSeverity =
    args.damagedPartCount >= 5 || repairRatio >= 0.4
      ? 'heavy'
      : args.damagedPartCount >= 2 || repairRatio >= 0.1
        ? 'medium'
        : 'light';
  const [min, max] = severityRanges[accidentSeverity];
  return Math.min(max, min + stableVariation(`${args.vehicleGameId}:${args.part}`));
}

// Yeni olaylar parçaları doğrudan saklar. Eski olaylarda ise metindeki parça
// adlarını okuyarak şema ile açıklamanın aynı kalmasını sağlarız.
export function damagedPartsForEvent(description: string, storedParts?: string[]) {
  if (storedParts?.length) return [...new Set(storedParts)];
  const normalizedDescription = description.toLocaleLowerCase('tr-TR');
  return Object.entries(bodyPartLabels)
    .filter(([, label]) => normalizedDescription.includes(label.toLocaleLowerCase('tr-TR')))
    .map(([part]) => part);
}
import { CAR_PART_LABELS, VEHICLE_PART_CATALOGS } from '../../shared/vehicleParts';
