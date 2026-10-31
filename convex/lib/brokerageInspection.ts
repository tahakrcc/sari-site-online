import type { Infer } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import { brokerageInspectionKind, brokerageInspectionReport } from './brokerageValidators';

export type InspectionKind = Infer<typeof brokerageInspectionKind>;
export function brokerageInspectionFee(kind: InspectionKind, publicAskingPrice: number) {
  if (!Number.isSafeInteger(publicAskingPrice) || publicAskingPrice <= 0) throw new Error('BROKERAGE_INVALID_ASKING_PRICE');
  const band = publicAskingPrice <= 500000 ? 1 : publicAskingPrice <= 1000000 ? 2 : publicAskingPrice <= 1500000 ? 3 : publicAskingPrice <= 2000000 ? 4 : 5;
  return kind === 'visual' ? 0 : band * (kind === 'records' ? 1000 : 5000);
}
export const inspectionDuration = (kind: InspectionKind) => kind === 'visual' ? 0 : kind === 'records' ? 5000 : 15000;
export const inspectionScope = (kind: InspectionKind) => kind === 'visual' ? 'Yalnız görünür kusurlar; gizli hasar veya pert teşhisi değildir.'
  : kind === 'records' ? 'Yalnız oyundaki kayıtlı geçmiş; kayıt dışı hasar ve mekanik sağlık kapsam dışıdır.'
    : 'Oyunda tanımlı gerçek kilometre, mekanik kondisyon, parça, şasi, airbag ve kalıcı pert geçmişi. Tanımlanmamış alanlar bilinmiyor kalır.';

export function projectInspection(secret: Doc<'brokerageSessionSecrets'>, kind: InspectionKind): Infer<typeof brokerageInspectionReport> {
  const empty: Infer<typeof brokerageInspectionReport> = { scope: kind, source: kind === 'visual' ? 'Görünür bulgu' : kind === 'records' ? 'Oyun kayıt sorgusu' : 'Kapsamlı oyun ekspertizi',
    disclaimer: `${inspectionScope(kind)} Fiyat, kâr veya onarım başarısı garantisi vermez.`, currentDamageClass: null, worstHistoricalDamageClass: null,
    hasTotalLossHistory: null, structuralCondition: null, airbagCondition: null, trueMileage: null,
    enginePercent: null, transmissionPercent: null, bodyPercent: null, paintedParts: null, replacedParts: null,
    damagedParts: null, repairCost: null, drivability: null };
  if (kind === 'visual') return { ...empty, damagedParts: secret.visibleDamagedParts ?? null };
  if (kind === 'records') return { ...empty, worstHistoricalDamageClass: secret.recordedHistory?.worstDamageClass ?? null,
    hasTotalLossHistory: secret.recordedHistory?.hasTotalLossHistory ?? null };
  return { ...empty, currentDamageClass: secret.currentDamageClass, worstHistoricalDamageClass: secret.worstHistoricalDamageClass,
    hasTotalLossHistory: secret.hasTotalLossHistory, structuralCondition: secret.structuralCondition, airbagCondition: secret.airbagCondition,
    trueMileage: secret.trueMileage, enginePercent: secret.enginePercent, transmissionPercent: secret.transmissionPercent, bodyPercent: secret.bodyPercent,
    paintedParts: secret.paintedParts, replacedParts: secret.replacedParts, damagedParts: secret.damagedParts, repairCost: secret.repairCost,
    drivability: secret.drivability ?? null };
}
