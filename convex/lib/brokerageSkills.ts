import type { Infer } from 'convex/values';
import { brokerageSkillKey } from './brokerageContent';
export type BrokerageSkillKey = Infer<typeof brokerageSkillKey>;
export const BROKERAGE_SKILL_KEYS = ['bargaining', 'persuasion', 'peopleReading', 'vehicleKnowledge', 'marketKnowledge', 'connections'] as const;
export function skillEffect(skill: BrokerageSkillKey, level: number) {
  if (!Number.isSafeInteger(level) || level < 1 || level > 10) throw new Error('BROKERAGE_INVALID_SKILL_LEVEL');
  const tier = level >= 9 ? 9 : level >= 6 ? 6 : level >= 3 ? 3 : 1;
  const effects = {
    bargaining: `Pazarlık payında +${(level - 1) * 2} yüzde puan avantaj; gizli tabanın altına inmez.`,
    persuasion: `Uygun ikna kontrolünde +${(level - 1) * 2} yüzde puan; toplam olasılık %10–90, kesin ret değişmez.`,
    peopleReading: tier === 9 ? 'Kişiliğe uygun yaklaşım önerisi; yalan/hasar teşhisi değildir.' : tier === 6 ? 'Sözler arası tutarlılık ipucu; kesin teşhis değildir.' : tier === 3 ? 'Tutum ipucu; kesin teşhis değildir.' : 'Temel tutum açıklaması.',
    vehicleKnowledge: tier === 9 ? 'Yapısal kontrol gerekçeli sorular.' : tier === 6 ? 'Mekanik belirti soruları.' : tier === 3 ? 'Boya/değişen teknik soruları.' : 'Temel araç soruları; rapor yerine geçmez.',
    marketKnowledge: `Sabit tahmin çevresinde ±%${(25 - (level - 1) * 15 / 9).toFixed(2)} aralık; gerçek değer veya kâr garantisi değildir.`,
    connections: `Sonraki normal arama %${(level - 1) * 3} daha kısa; özel havuz ve mevcut arama değişmez.`,
  };
  return effects[skill];
}

export function marketEstimate(sessionId: string, askingPrice: number, level: number) {
  if (!Number.isSafeInteger(askingPrice) || askingPrice < 1) throw new Error('BROKERAGE_INVALID_NUMBER');
  skillEffect('marketKnowledge', level);
  let hash = 2166136261;
  for (const c of `${sessionId}:market-estimate-v1`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  // A stable heuristic based on the visible asking price, not the hidden floor
  // or true/reference valuation. Narrowing uncertainty never reveals a secret.
  const center = Math.max(1, Math.round(askingPrice * (0.8 + (hash % 2001) / 10_000)));
  const uncertaintyPercent = 25 - (level - 1) * 15 / 9;
  return { lower: Math.max(1, Math.floor(center * (1 - uncertaintyPercent / 100))),
    upper: Math.min(Number.MAX_SAFE_INTEGER, Math.ceil(center * (1 + uncertaintyPercent / 100))), uncertaintyPercent,
    disclaimer: 'Satıcının istediği bedel üzerinden sabit tahmin. Gerçek değer, hasar teşhisi, satış veya kâr garantisi değildir.' };
}
