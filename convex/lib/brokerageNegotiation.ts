import type { Infer } from 'convex/values';
import type { Doc } from '../_generated/dataModel';
import { brokerageConversationView } from './brokerageValidators';
import type { BrokerageContent, BrokerageDialogueNode } from './brokerageContent';
import type { BrokerageSkills } from './brokerage';
import { CHECKED_MARGIN_PROFILE } from './brokeragePricing';

type Personality = BrokerageContent['personality'];
export function dialogueChoiceText(choice: BrokerageDialogueNode['choices'][number], skills: BrokerageSkills) {
  if (!choice.technicalQuestion) return ({
    'Bakım ve kullanım geçmişini dinlemek isterim.': 'Aracı nasıl kullandınız, bakımları düzenli mi?',
    'Kısa bir kontrol sonrası fiyatı konuşalım.': 'Önce araca bakayım, sonra fiyatı konuşalım.',
    'Araca gösterdiğiniz özeni anlatır mısınız?': 'Bu araç sizdeyken neler yapıldı?',
    'Bütçemi ve beklentimi açıkça konuşalım.': 'Aklımdaki bütçeyi de söyleyeyim, ona göre bakalım.',
    'Teknik durum için kontrol planını konuşalım.': 'Mekanik durumu birlikte kontrol edelim mi?',
    'Acele etmeden fiyatı değerlendirelim.': 'Biraz düşünerek fiyatı konuşalım.',
    'İkimizin de kabul edebileceği tutarı konuşalım.': 'İkimize de uyacak bir rakam bulabilir miyiz?',
    'Net bir teklif hazırlıyorum.': 'Size net bir rakam söyleyeyim.',
  } as Record<string, string>)[choice.text] ?? choice.text;
  return skills.vehicleKnowledge >= 9 ? 'Şasi ve airbag için yapısal kontrol isteyebilir miyim?'
    : skills.vehicleKnowledge >= 6 ? 'Motor ve şanzımanda gözlediğiniz belirtiler var mı?'
      : 'Boya ve değişen parçalar hakkında bilgi verir misiniz?';
}
export const PERSONALITY_APPROACH = {
  hurried: 'direct', attached: 'respect', experienced: 'evidence',
  skeptical: 'openness', talkative: 'listen', stubborn: 'patient',
} as const;
// Legacy fallback and initial template defaults; explicit visualKey takes precedence.
export const PERSONALITY_VISUAL_KEY = {
  hurried: 'emre', attached: 'kemal', experienced: 'murat', skeptical: 'selim', talkative: 'hasan', stubborn: 'orhan',
} as const;
export const clampNegotiation = (n: number) => Math.max(0, Math.min(100, n));

export function repetitionResponse(personality: Personality, repeats: number, offer = false) {
  const impatient = personality === 'hurried' || personality === 'stubborn';
  const loss = repeats === 0 ? 0 : [0, 8, 20, 35, 45][Math.min(4, repeats)] + (impatient ? 4 : personality === 'talkative' ? -2 : 0);
  const subject = offer ? 'Bu tutarı' : 'Bu konuyu';
  const speech = repeats === 0 ? '' : repeats === 1
    ? `${subject} az önce konuştuk. Yeni bir gerekçen varsa dinlerim.`
    : repeats === 2 ? (impatient ? 'Aynı yerde dönüp duruyoruz. Vaktimi boşa harcamayalım.' : 'Sana cevap verdim. Aynı şeyi tekrar etmek beni rahatsız ediyor.')
    : 'Bu şekilde devam ederse görüşmeyi bitireceğim. Yeni bir şey konuşalım.';
  return { loss, speech, expression: repeats >= 2 ? 'angry' as const : repeats === 1 ? 'skeptical' as const : 'neutral' as const };
}

// Only conversational acknowledgements vary. Authored vehicle facts remain intact.
export function dialogueAcknowledgement(personality: Personality, sessionId: string, turn: number, approach: string) {
  const lines = {
    hurried: ['Tamam, kısa konuşalım.', 'Peki, hemen bakalım.'],
    attached: ['Tabii, araca iyi baktım.', 'Anlatayım; benim için kıymetli bir araç.'],
    experienced: ['Olur, beraber bakalım.', 'Haklısın, gördüğümüz üzerinden konuşalım.'],
    skeptical: ['Peki, ama kayıtlarla da karşılaştıralım.', 'Olur, önce netleştirelim.'],
    talkative: ['Bak, onu anlatayım.', 'Tabii, bu araçta anlatacak şey çok.'],
    stubborn: ['Dinlerim, ama fiyatımın da bir sebebi var.', 'Peki, ne düşündüğünü söyle.'],
  };
  const subject: Record<string, [string, string]> = {
    direct: ['Araca hızlıca bakalım.', 'Seni bekletmeden göstereyim.'],
    respect: ['Bakımlarını anlatayım.', 'Neler yaptırdığımı söyleyeyim.'],
    evidence: ['Kayıtları birlikte inceleyelim.', 'Kontrol sonucuna beraber bakalım.'],
    openness: ['Aklındaki bütçeyi duymak isterim.', 'Açık konuşalım, sen ne düşünüyorsun?'],
    listen: ['Nasıl kullandığımı anlatayım.', 'Bakım geçmişinden başlayayım.'],
    patient: ['Aceleye gerek yok.', 'Düşünerek karar verelim.'],
  };
  let hash = 0;
  for (const c of `${sessionId}:${turn}:${approach}`) hash = (Math.imul(hash, 31) + c.charCodeAt(0)) >>> 0;
  return `${lines[personality][hash % 2]} ${subject[approach]?.[hash % 2] ?? ''}`.trim();
}

/** Only replaces old stock phrases; an admin's authored vehicle facts remain intact. */
export function naturalSellerSpeech(speech: string, claim?: { mileage: number }): string {
  if (speech === 'Anlattıklarımı kayıtlarla kontrol edebilirsiniz. Söylediklerim ekspertiz yerine geçmez.'
    || speech === 'Bildiklerimi anlattım. İstersen araç ve kayıtları beraber kontrol edelim.') {
    return claim ? `İlanda ${claim.mileage.toLocaleString('tr-TR')} kilometre yazıyor. Bakım ve hasarı birlikte kontrol edelim.`
      : 'Bakım ve hasarı birlikte kontrol edelim.';
  }
  return ({
    'Teklifini tutar olarak yazabilirsin; kabul edersem ödeme ayrıca onaylanır.': 'Aklındaki rakam nedir, ona göre konuşalım.',
    'Son teklifini dinliyorum. Tutarı kendin yazabilirsin.': 'Peki, son düşündüğün rakamı söyle bakalım.',
    'Kontrolden sonra teklifini konuşabiliriz.': 'Araca baktıysan şimdi fiyatını konuşabiliriz.',
    'Anlaşabilmemiz için teklif tutarını yazmalısın.': 'Bir rakam söyle, ikimize de uyarsa anlaşırız.',
  } as Record<string, string>)[speech] ?? speech;
}

export function sellerOfferSpeech(personality: Personality, amount: number, counterPrice: number | null,
  accepted: boolean, tooLow: boolean): string {
  const price = amount.toLocaleString('tr-TR');
  if (accepted) return ({
    hurried: `Tamam, ${price} liraya anlaşalım. Satın almayı onaylayabilirsin.`,
    attached: `Peki, ${price} liraya bırakırım. Umarım iyi bakarsın; satın almayı onaylayabilirsin.`,
    experienced: `${price} lira makul. Anlaştık, satın almayı onaylayabilirsin.`,
    skeptical: `Bu rakam bana uydu. ${price} liraya anlaşalım; satın almayı onaylayabilirsin.`,
    talkative: `Peki, ${price} liraya el sıkışalım. Satın almayı onaylayabilirsin.`,
    stubborn: `Tamam, ${price} lirada anlaştık. Satın almayı onaylayabilirsin.`,
  } as Record<Personality, string>)[personality];
  const counter = counterPrice?.toLocaleString('tr-TR');
  const opening = tooLow ? 'Bu rakam bana epey düşük geldi.' : ({
    hurried: 'Bu rakama olmaz, vaktimiz az.', attached: 'Araca verdiğim emeğe göre düşük kaldı.',
    experienced: 'Aracın durumuna göre biraz düşük.', skeptical: 'Bu teklifle anlaşmam zor.',
    talkative: 'Biraz daha yaklaşabilirsek olur.', stubborn: 'O rakama bırakmam.',
  } as Record<Personality, string>)[personality];
  return counter ? `${opening} ${counter} liraya bırakabilirim.` : opening;
}

// Version-one balance profile. Percentage points apply to the bargaining margin,
// never to the car's whole value. Step 13 must calibrate these before release.
export function requiredOffer(asking: number, floor: number, bargaining: number, concession: number, trust: number, personality: Personality) {
  const flexibility = { hurried: 25, attached: 8, experienced: 15, skeptical: 10, talkative: 18, stubborn: 5 }[personality];
  const points = Math.min(90, flexibility + (bargaining - 1) * 2 + Math.min(30, concession) + Math.max(0, trust - 50) / 5);
  return Math.max(floor, Math.min(asking, asking - Math.floor((asking - floor) * points / 100)));
}

// Stable per session and revision, so reconnecting cannot reroll persuasion.
export function persuasionSucceeds(sessionId: string, turn: number, skill: number, matched: boolean) {
  let hash = 2166136261;
  for (const c of `${sessionId}:${turn}:persuasion-v1`) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619) >>> 0;
  const chance = Math.min(90, Math.max(10, (matched ? 65 : 25) + (skill - 1) * 2));
  return hash % 100 < chance;
}

export function inspectionAppealSucceeds(sessionId: string, skill: number) {
  // Separate fixed roll from dialogue choices. Timing and retries cannot reroll.
  return persuasionSucceeds(`${sessionId}:inspection-appeal-v1`, 0, skill, false);
}

export function advanceDialogueNegotiation(previous: NonNullable<Doc<'brokerageSessionSecrets'>['negotiation']>, args: {
  sessionId: string; turn: number; persuasion: number; personality: Personality; approach: string; verifiedEvidence: boolean; topic?: string; freshEvidence?: boolean;
}) {
  const matched = args.approach === PERSONALITY_APPROACH[args.personality];
  const evidence = args.verifiedEvidence && args.approach === 'evidence' && !previous.tactics.includes('verified_report');
  const marker = args.topic ? `topic:${args.topic}` : args.approach;
  const repeats = evidence || args.freshEvidence ? 0 : previous.tactics.filter(t => t === marker).length;
  // Rewording a tactic must not farm persuasion rewards.
  const success = !previous.tactics.includes(args.approach) && persuasionSucceeds(args.sessionId, args.turn, args.persuasion, matched);
  return { ...previous,
    trust: clampNegotiation(previous.trust + (repeats ? -4 * Math.min(repeats, 3) : matched ? 12 : 2)),
    patience: clampNegotiation(previous.patience - (repeats ? repetitionResponse(args.personality, repeats).loss : args.personality === 'hurried' && !matched ? 12 : 5)),
    concession: Math.min(30, previous.concession + (success ? matched ? 8 : 3 : 0) + (evidence ? CHECKED_MARGIN_PROFILE.verifiedEvidencePoints : 0)),
    tactics: [...previous.tactics, args.approach, ...(args.topic ? [marker] : []), ...(evidence ? ['verified_report'] : []), ...(args.freshEvidence ? ['discussed_report'] : [])],
  };
}

export function conversationView(node: BrokerageDialogueNode, skills: BrokerageSkills, facts: string[],
  expression: Infer<typeof brokerageConversationView>['expression'], counterPrice: number | null,
  personality: Personality): Infer<typeof brokerageConversationView> {
  const names = { direct: 'Kısa ve net ilerlemek', respect: 'Bakımına saygı göstermek', evidence: 'Somut gerekçelerle konuşmak',
    openness: 'Açık ve tutarlı olmak', listen: 'Sözünü kesmeden dinlemek', patient: 'Kararı ona bırakarak sabırlı ilerlemek' };
  return { choices: node.choices.map(choice => {
    const reason = choice.minimumSkill && skills[choice.minimumSkill.skill] < choice.minimumSkill.level
      ? `Gerekli yetenek seviyesi: ${choice.minimumSkill.level}`
      : choice.requiresFact && !facts.includes(choice.requiresFact) ? 'Önce ilgili doğrulanmış raporu edinmelisin.' : null;
    return { id: choice.id, text: dialogueChoiceText(choice, skills), enabled: reason === null, reason };
  }), expression, counterPrice,
  hint: skills.peopleReading >= 9 ? `${names[PERSONALITY_APPROACH[personality]]} yardımcı olabilir; sonuç garanti değildir.`
    : skills.peopleReading >= 6 ? 'Önceki sözleriyle tutarlılığına dikkat et; tavrı hasar kanıtı değildir.'
    : skills.peopleReading >= 3 ? (expression === 'angry' ? 'Görüşmeyi uzatmak istemiyor.' : 'Tavrını ve söylediklerini birlikte değerlendir.')
    : 'Satıcının sözleri beyandır; araç durumu henüz doğrulanmış olmayabilir.' };
}

export function initialNegotiation(secret: Doc<'brokerageSessionSecrets'>) {
  return { trust: 50, patience: secret.patience, concession: 0, tactics: [] as string[] };
}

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
