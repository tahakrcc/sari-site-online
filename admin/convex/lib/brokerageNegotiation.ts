import type { BrokerageContent, BrokerageDialogueNode } from './brokerageContent';
type Personality = BrokerageContent['personality'];
export const PERSONALITY_APPROACH = {
  hurried: 'direct', attached: 'respect', experienced: 'evidence',
  skeptical: 'openness', talkative: 'listen', stubborn: 'patient',
} as const;
// Legacy fallback and initial template defaults; explicit visualKey takes precedence.
export const PERSONALITY_VISUAL_KEY = {
  hurried: 'emre', attached: 'kemal', experienced: 'murat', skeptical: 'selim', talkative: 'hasan', stubborn: 'orhan',
} as const;
const profiles = {
  hurried: ['Emre', 'Apartman önü', 'Birazdan çıkacağım. Araca bak, aklına takılanı sor.'],
  attached: ['Kemal', 'Apartman önü', 'Bu araç yıllardır bende. İyi birine gitmesini isterim.'],
  experienced: ['Murat', 'Sanayi', 'Hoş geldin. Araca bir bak, masrafı varsa açıkça konuşuruz.'],
  skeptical: ['Selim', 'Küçük galeri', 'Buyur, araca bak. Aklına takılan bir şey varsa sor.'],
  talkative: ['Hasan', 'Çiftlik', 'Hoş geldin. Bu arabayla az yol yapmadık, ne merak ediyorsan sor.'],
  stubborn: ['Orhan', 'Oto pazarı', 'Araca bak. Fiyatı da belli, yine de teklifini dinlerim.'],
} as const;

// Reviewed templates can be copied into an admin draft, never auto-published.
export function brokeragePersonalityTemplate(personality: Personality): BrokerageContent {
  const [npcName, locationName, speech] = profiles[personality];
  const choices: BrokerageDialogueNode['choices'] = [
    { id: 'listen', text: 'Bakım ve kullanım geçmişini dinlemek isterim.', nextNodeId: 'details', approach: 'listen' },
    { id: 'direct', text: 'Kısa bir kontrol sonrası fiyatı konuşalım.', nextNodeId: 'price', approach: 'direct' },
    { id: 'respect', text: 'Araca gösterdiğiniz özeni anlatır mısınız?', nextNodeId: 'details', approach: 'respect' },
  ];
  // Rotate the three positions independently of the best-matching approach.
  const offset = Object.keys(profiles).indexOf(personality) % 3;
  return { npcName, locationName, personality, visualKey: PERSONALITY_VISUAL_KEY[personality], honestyMin: 0, honestyMax: 100, patienceMin: 20, patienceMax: 100,
    entryNodeId: 'hello', nodes: [
      { id: 'hello', speech, kind: 'dialogue', opensOffers: false, choices: [...choices.slice(offset), ...choices.slice(0, offset)] },
      { id: 'details', speech: 'Bildiklerimi anlattım. İstersen araç ve kayıtları beraber kontrol edelim.', kind: 'dialogue', opensOffers: false, choices: [
        { id: 'open', text: 'Bütçemi ve beklentimi açıkça konuşalım.', nextNodeId: 'price', approach: 'openness' },
        { id: 'technical', text: 'Teknik durum için kontrol planını konuşalım.', nextNodeId: 'price', approach: 'evidence', minimumSkill: { skill: 'vehicleKnowledge', level: 3 }, technicalQuestion: true },
        { id: 'patient', text: 'Acele etmeden fiyatı değerlendirelim.', nextNodeId: 'price', approach: 'patient' },
      ] },
      { id: 'price', speech: 'Aklındaki rakam nedir, ona göre konuşalım.', kind: 'dialogue', opensOffers: true, choices: [
        { id: 'explain', text: 'Doğrulanmış rapordaki bulguları değerlendirelim.', nextNodeId: 'final', approach: 'evidence', requiresFact: 'inspection_report' },
        { id: 'fair', text: 'İkimizin de kabul edebileceği tutarı konuşalım.', nextNodeId: 'final', approach: PERSONALITY_APPROACH[personality] },
        { id: 'leave', text: 'Bu şartlarda ilerlemeyeceğim.', nextNodeId: 'exit' },
      ] },
      { id: 'final', speech: 'Peki, son düşündüğün rakamı söyle bakalım.', kind: 'dialogue', opensOffers: true, choices: [
        { id: 'clear', text: 'Net bir teklif hazırlıyorum.', nextNodeId: 'agreement', approach: 'direct' },
        { id: 'patient', text: 'Kararınıza saygı duyuyorum; son kez düşünelim.', nextNodeId: 'agreement', approach: 'patient' },
        { id: 'leave', text: 'Anlaşamadık, görüşmeyi bitirelim.', nextNodeId: 'exit' },
      ] },
      { id: 'agreement', speech: 'Kabul için teklif tutarını göndermelisin.', kind: 'agreement', opensOffers: false, choices: [] },
      { id: 'exit', speech: 'Başka bir zaman görüşürüz.', kind: 'exit', opensOffers: false, choices: [] },
    ] };
}
