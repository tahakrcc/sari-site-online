import { v, type Infer } from 'convex/values';
import { brokerageVisualKey } from './brokerageValidators';

export const brokerageSkillKey = v.union(v.literal('bargaining'), v.literal('persuasion'), v.literal('peopleReading'), v.literal('vehicleKnowledge'), v.literal('marketKnowledge'), v.literal('connections'));
export const brokerageApproach = v.union(v.literal('direct'), v.literal('respect'), v.literal('evidence'), v.literal('openness'), v.literal('listen'), v.literal('patient'));
export const brokeragePersonality = v.union(v.literal('hurried'), v.literal('attached'), v.literal('experienced'), v.literal('skeptical'), v.literal('talkative'), v.literal('stubborn'));
export const brokerageDialogueNode = v.object({
  id: v.string(), speech: v.string(), kind: v.union(v.literal('dialogue'), v.literal('agreement'), v.literal('exit')),
  opensOffers: v.boolean(),
  choices: v.array(v.object({ id: v.string(), text: v.string(), nextNodeId: v.string(),
    minimumSkill: v.optional(v.object({ skill: brokerageSkillKey, level: v.number() })),
    approach: v.optional(brokerageApproach),
    technicalQuestion: v.optional(v.boolean()),
    requiresFact: v.optional(v.union(v.literal('history_report'), v.literal('inspection_report'))),
  })),
});
export const brokerageContent = v.object({
  npcName: v.string(), locationName: v.string(),
  personality: brokeragePersonality,
  visualKey: v.optional(brokerageVisualKey),
  honestyMin: v.number(), honestyMax: v.number(), patienceMin: v.number(), patienceMax: v.number(),
  sceneStorageId: v.optional(v.id('_storage')),
  inspectionPolicy: v.optional(v.union(v.literal('allowed'), v.literal('denied'), v.literal('soft_refusal'))),
  entryNodeId: v.string(), nodes: v.array(brokerageDialogueNode),
});
export type BrokerageContent = Infer<typeof brokerageContent>;
export type BrokerageDialogueNode = Infer<typeof brokerageDialogueNode>;

export const DEFAULT_BROKERAGE_CONTENT: BrokerageContent = {
  npcName: 'Murat', locationName: 'Sanayi', personality: 'experienced',
  honestyMin: 20, honestyMax: 90, patienceMin: 30, patienceMax: 80, entryNodeId: 'hello',
  nodes: [
    { id: 'hello', speech: 'Hoş geldin. Önce aracı konuşalım.', kind: 'dialogue', opensOffers: false, choices: [
      { id: 'history', text: 'Aracın geçmişini anlatır mısınız?', nextNodeId: 'price' },
      { id: 'inspect', text: 'Aracı kontrol ederek ilerleyelim.', nextNodeId: 'price' },
      { id: 'leave', text: 'Şimdilik vazgeçiyorum.', nextNodeId: 'exit' },
    ] },
    { id: 'price', speech: 'Kontrolden sonra teklifini konuşabiliriz.', kind: 'dialogue', opensOffers: true, choices: [
      { id: 'offer', text: 'Fiyat için anlaşalım.', nextNodeId: 'agreement' },
      { id: 'reason', text: 'Bulguları dikkate alarak anlaşalım.', nextNodeId: 'agreement', minimumSkill: { skill: 'vehicleKnowledge', level: 3 } },
      { id: 'leave', text: 'Bu şartlarda ilerlemeyeceğim.', nextNodeId: 'exit' },
    ] },
    { id: 'agreement', speech: 'Anlaşmayı ödeme öncesi gözden geçirebilirsin.', kind: 'agreement', opensOffers: false, choices: [] },
    { id: 'exit', speech: 'Başka bir zaman görüşürüz.', kind: 'exit', opensOffers: false, choices: [] },
  ],
};

// Drafts may contain incomplete graphs, but cannot grow without bound.
export function assertBrokerageDraftSize(content: BrokerageContent) {
  if (content.nodes.length > 40 || content.npcName.length > 200 || content.locationName.length > 200
    || content.entryNodeId.length > 80 || content.nodes.some(node => node.id.length > 80 || node.speech.length > 2000
      || node.choices.length > 6 || node.choices.some(choice => choice.id.length > 80 || choice.text.length > 500 || choice.nextNodeId.length > 80))) {
    throw new Error('BROKERAGE_CONTENT_TOO_LARGE');
  }
}

export function validateBrokerageContent(content: BrokerageContent, maxTurns = 8): string[] {
  if (content.nodes.length > 40) return ['Diyalog en fazla 40 düğüm içermeli.'];
  const errors: string[] = [];
  const error = (message: string) => { if (!errors.includes(message)) errors.push(message); };
  const text = (value: string, max: number) => value.trim().length > 0 && value.length <= max;
  const key = (value: string) => /^[a-zA-Z0-9_-]{1,64}$/.test(value);
  if (!text(content.npcName, 60)) error('NPC adı 1–60 karakter olmalı.');
  if (!text(content.locationName, 80)) error('Mekân adı 1–80 karakter olmalı.');
  for (const [label, min, max] of [['Dürüstlük', content.honestyMin, content.honestyMax], ['Sabır', content.patienceMin, content.patienceMax]] as const) {
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 0 || max > 100 || min > max) error(`${label} aralığı 0–100 arasında tam sayı olmalı.`);
  }
  if (!content.nodes.length || content.nodes.length > 40) error('Diyalog 1–40 düğüm içermeli.');
  const nodes = new Map<string, BrokerageDialogueNode>();
  for (const node of content.nodes) {
    if (!key(node.id) || nodes.has(node.id)) error(`Geçersiz veya yinelenen düğüm kimliği: ${node.id}`);
    nodes.set(node.id, node);
    if (!text(node.speech, 240)) error(`${node.id}: NPC sözü 1–240 karakter olmalı.`);
    if (node.kind === 'dialogue') {
      if (node.choices.length !== 3) error(`${node.id}: tam üç cevap gerekli.`);
      if (!node.choices.some(choice => !choice.minimumSkill || choice.minimumSkill.level === 1)) error(`${node.id}: en az bir başlangıç seviyesinde erişilebilir cevap gerekli.`);
    } else if (node.choices.length || node.opensOffers) error(`${node.id}: sonuç düğümü seçenek veya teklif açamaz.`);
    const choiceIds = new Set<string>();
    for (const choice of node.choices) {
      if (!key(choice.id) || choiceIds.has(choice.id)) error(`${node.id}: geçersiz veya yinelenen cevap kimliği.`);
      choiceIds.add(choice.id);
      if (!text(choice.text, 120)) error(`${node.id}/${choice.id}: cevap 1–120 karakter olmalı.`);
      if (choice.minimumSkill && (!Number.isInteger(choice.minimumSkill.level) || choice.minimumSkill.level < 1 || choice.minimumSkill.level > 10)) error(`${node.id}/${choice.id}: beceri seviyesi 1–10 olmalı.`);
      if (choice.technicalQuestion && (choice.minimumSkill?.skill !== 'vehicleKnowledge' || choice.minimumSkill.level < 3)) error(`${node.id}/${choice.id}: teknik soru en az Araç Bilgisi 3 gerektirir.`);
      if (node.choices.every(item => item.requiresFact || (item.minimumSkill && item.minimumSkill.level > 1))) error(`${node.id}: bulgu gerektirmeyen başlangıç yolu gerekli.`);
    }
  }
  if (!nodes.has(content.entryNodeId)) error('Başlangıç düğümü bulunamadı.');
  if (nodes.get(content.entryNodeId)?.kind !== 'dialogue') error('Başlangıç düğümü konuşma olmalı.');
  for (const node of content.nodes) for (const choice of node.choices) {
    if (!nodes.has(choice.nextNodeId)) error(`${node.id}/${choice.id}: hedef düğüm bulunamadı.`);
  }
  for (const node of content.nodes) {
    if (node.kind === 'dialogue' && !node.choices.some(choice => !choice.requiresFact && (!choice.minimumSkill || choice.minimumSkill.level === 1)
      && nodes.has(choice.nextNodeId) && nodes.get(choice.nextNodeId)?.kind !== 'exit')) {
      error(`${node.id}: yalnızca ayrılma değil, başlangıç seviyesinde bir ilerleme yolu gerekli.`);
    }
  }
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const lengths = new Map<string, number>();
  const visit = (id: string): number => {
    if (visiting.has(id)) { error('Diyalog döngü içeriyor; sonlu bir sonuç yolu gerekli.'); return 99; }
    if (lengths.has(id)) return lengths.get(id)!;
    const node = nodes.get(id);
    if (!node) return 99;
    visited.add(id); visiting.add(id);
    const length = node.kind === 'dialogue' ? 1 + Math.max(0, ...node.choices.map(choice => visit(choice.nextNodeId))) : 0;
    visiting.delete(id); lengths.set(id, length);
    return length;
  };
  if (nodes.has(content.entryNodeId) && visit(content.entryNodeId) > maxTurns) error(`Bir konuşma yolu ${maxTurns} oyuncu turunu aşıyor.`);
  for (const node of content.nodes) if (!visited.has(node.id)) error(`${node.id}: başlangıçtan erişilemiyor.`);
  if (!content.nodes.some(node => node.kind === 'exit')) error('Görüşmeyi bitiren sonuç düğümü gerekli.');
  // All valid paths are acyclic and reach a terminal. Skill-gated choices may
  // supplement, but never replace, the free path checked above.
  return errors;
}
