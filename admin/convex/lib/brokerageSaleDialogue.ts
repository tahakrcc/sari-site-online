import type { BrokerageSaleClaim, ClaimAssessment } from './brokerageSaleClaims';
import { vehiclePartLabel } from '../../shared/vehicleParts';

export type SaleBuyer = 'emre' | 'kemal' | 'murat' | 'selim' | 'hasan' | 'orhan';
export type SaleTopic = 'opening' | 'mileage' | 'body' | 'damage' | 'mechanical' | 'evidence';
export type SaleExpression = 'neutral' | 'pleased' | 'skeptical' | 'angry' | 'deal-ready';
export type SaleReply = 'honest' | 'selective' | 'deny' | 'show_record';

const topicField: Record<Exclude<SaleTopic, 'opening' | 'evidence'>, (keyof BrokerageSaleClaim)[]> = {
  mileage: ['mileage'], body: ['paintedParts', 'replacedParts', 'damagedParts'],
  damage: ['damageClass', 'structuralCondition', 'airbagStatus'],
  mechanical: ['enginePercent', 'transmissionPercent'],
};

const personality = {
  emre: { patience: 10, doubt: 2, opening: 'Araca bakayım. Vaktim biraz kısıtlı, doğrudan konuşalım.',
    repeated: 'Bunu konuştuk. Yeni bir bilgin varsa söyle.', angry: 'Aynı şeyi tekrar edip durma; zamanım kısıtlı.' },
  kemal: { patience: 5, doubt: 7, opening: 'Güzel bakılmış gibi duruyor. Sende nasıl kullanıldı?',
    repeated: 'Bunu duydum. Bakımıyla ilgili başka bir şey var mı?', angry: 'Sözünü tekrar etmen güven vermiyor.' },
  murat: { patience: 6, doubt: 12, opening: 'Önce durumunu anlayayım; kaporta ve mekanik önemli benim için.',
    repeated: 'Aynı açıklamayı aldım. Yeni bir kayıt varsa göster.', angry: 'Aynı sözü tekrar etmek teknik durumu değiştirmez.' },
  selim: { patience: 7, doubt: 14, opening: 'Galerime alacağım için kayıtlarına da bakmam gerekecek.',
    repeated: 'Bu bilgiyi not ettim. Yeni bir dayanağın var mı?', angry: 'Tutarsız bir anlatımla ilerleyemem.' },
  hasan: { patience: 4, doubt: 5, opening: 'Acele etmeyelim. Aracı biraz anlat, sonra fiyatına bakarız.',
    repeated: 'Bunu az önce konuştuk. Başka bir ayrıntı anlat.', angry: 'Aynı yerde dönüyoruz, beni dinlemiyorsun.' },
  orhan: { patience: 9, doubt: 9, opening: 'Bütçem belli, ama araç içime sinerse konuşuruz.',
    repeated: 'Duydum. Fikrimi değiştirecek yeni bir şey söyle.', angry: 'Israrla aynı sözü söylemen kararımı değiştirmiyor.' },
} satisfies Record<SaleBuyer, { patience: number; doubt: number; opening: string; repeated: string; angry: string }>;
export const DEFAULT_SALE_BUYER_OPENING_LINES: Record<SaleBuyer, string> = {
  emre: personality.emre.opening, kemal: personality.kemal.opening,
  murat: personality.murat.opening, selim: personality.selim.opening,
  hasan: personality.hasan.opening, orhan: personality.orhan.opening,
};

const questions: Record<SaleTopic, string[]> = {
  opening: ['Önce bildiklerini açıkça anlatır mısın?', 'Aracın durumunu baştan konuşalım mı?'],
  mileage: ['Kilometre orijinal mi, bildiğin bir işlem var mı?', 'Kilometre kaydıyla ilgili elinde bir bilgi var mı?'],
  body: ['Boya veya değişen var mı, nerelerinde?', 'Kaportada işlem gören yerleri söyler misin?'],
  damage: ['Kaza veya ağır hasar geçmişi var mı?', 'Şasiye ya da hava yastıklarına işlem yapıldı mı?'],
  mechanical: ['Motor ve şanzıman nasıl, masraf çıkarır mı?', 'Mekanikte yakında yapılacak bir iş var mı?'],
  evidence: ['Bunları doğrulayabileceğimiz bir kayıt var mı?', 'Ekspertiz veya bakım kaydına birlikte bakabilir miyiz?'],
};
export const DEFAULT_SALE_TOPIC_QUESTIONS: Record<SaleTopic, string[]> = questions;
const legacyOpening: Record<string, SaleBuyer> = {
  'Vaktim az. Aracın durumunu ve fiyatını net konuşalım.': 'emre',
  'Araca nasıl baktığını anlatırsan daha iyi anlaşırız.': 'kemal',
  'Aracın mekanik ve kaporta durumuna bakarak konuşalım.': 'murat',
  'Aracı yeniden satabileceğim için kayıtların tutarlı olması önemli.': 'selim',
  'Önce aracı ve neden sattığını anlat; acelem yok.': 'hasan',
  'Bütçem belli. Aracı açıkça anlat ki fiyatı konuşabilelim.': 'orhan',
};
const legacyQuestions: Record<string, string> = {
  'Aracı neden satıyorsun?': questions.opening[0],
  'Bu araçla ne kadar zamandır ilgileniyorsun?': questions.opening[1],
  'Kilometresi gerçek kullanımını yansıtıyor mu?': questions.mileage[0],
  'Kilometre kaydı hakkında ne biliyorsun?': questions.mileage[1],
  'Boyalı, değişen veya hasarlı parça var mı?': questions.body[0],
  'Kaportadaki işlemleri anlatır mısın?': questions.body[1],
  'Kaza, şasi veya airbag geçmişi var mı?': questions.damage[0],
  'Hasar kayıtlarını görmem mümkün mü?': questions.damage[1],
  'Motor ve şanzıman nasıl, onarım ihtiyacı var mı?': questions.mechanical[0],
  'Mekanik bakımını nasıl takip ettin?': questions.mechanical[1],
  'Söylediklerini destekleyen bir kayıt var mı?': questions.evidence[0],
  'Ekspertiz veya bakım belgesi gösterebilir misin?': questions.evidence[1],
};

const responseVoice: Record<SaleBuyer, { clear: string; vague: string; uncertain: string }> = {
  emre: { clear: 'Tamam, hızlıca diğer noktaya geçelim.', vague: 'Net konuşalım; vaktim az.',
    uncertain: 'Bunu teyit etmeden karar veremem.' },
  kemal: { clear: 'Bakımını anlatman iyi oldu.', vague: 'Araca nasıl baktığını biraz daha anlat.',
    uncertain: 'Bakım kaydı olsaydı içim rahat ederdi.' },
  murat: { clear: 'Bunu not ettim; teknik durumuna da bakacağım.', vague: 'Parça ve masrafı açık söylemelisin.',
    uncertain: 'Bu kısmı kontrol etmeden fiyat biçemem.' },
  selim: { clear: 'Kayıtla da uyuşursa hesabımı yaparım.', vague: 'Yeniden satış için bu bilgi eksik.',
    uncertain: 'Belge olmadan marjımı hesaplayamam.' },
  hasan: { clear: 'Anladım, biraz daha anlatabilirsin.', vague: 'Hikâyenin o kısmını açar mısın?',
    uncertain: 'Emin değilsen birlikte bakarız.' },
  orhan: { clear: 'Duydum; bütçeme uyarsa konuşuruz.', vague: 'Belirsiz sözle fiyat yükseltemem.',
    uncertain: 'Kanıt yoksa temkinli davranırım.' },
};
const topicFollowup: Record<SaleTopic, { clear: string; vague: string; uncertain: string }> = {
  opening: { clear: 'Aracın geçmişine de bakalım.', vague: 'Durumunu biraz daha açar mısın?', uncertain: 'Aracı tanımadan fiyat konuşmak zor.' },
  mileage: { clear: 'Kilometre kaydını da kontrol edeceğim.', vague: 'Kilometre benim için önemli; netleştirelim.', uncertain: 'Kayıtla karşılaştırmadan emin olamam.' },
  body: { clear: 'İşlem gören yerlere yakından bakacağım.', vague: 'Hangi parçalarda işlem olduğunu bilmem gerek.', uncertain: 'Kaportayı görmeden fiyat veremem.' },
  damage: { clear: 'Hasar kaydına da bakalım.', vague: 'Şasi ve hava yastığını açık konuşalım.', uncertain: 'Hasar geçmişi netleşmeden karar vermem.' },
  mechanical: { clear: 'Bir de çalışırken dinlemek isterim.', vague: 'Yakında masraf çıkaracak bir şey var mı?', uncertain: 'Mekanik kontrolü görmeden söz veremem.' },
  evidence: { clear: 'Belgeyi görürsem daha rahat ilerleriz.', vague: 'Elinde ne varsa birlikte bakalım.', uncertain: 'Kayıt olmadan biraz temkinli davranırım.' },
};
export type SaleBuyerResponseLines = {
  repeated: string; angry: string; clear: string; vague: string; uncertain: string;
};
export const DEFAULT_SALE_BUYER_RESPONSE_LINES: Record<SaleBuyer, SaleBuyerResponseLines> = {
  emre: { repeated: personality.emre.repeated, angry: personality.emre.angry, ...responseVoice.emre },
  kemal: { repeated: personality.kemal.repeated, angry: personality.kemal.angry, ...responseVoice.kemal },
  murat: { repeated: personality.murat.repeated, angry: personality.murat.angry, ...responseVoice.murat },
  selim: { repeated: personality.selim.repeated, angry: personality.selim.angry, ...responseVoice.selim },
  hasan: { repeated: personality.hasan.repeated, angry: personality.hasan.angry, ...responseVoice.hasan },
  orhan: { repeated: personality.orhan.repeated, angry: personality.orhan.angry, ...responseVoice.orhan },
};
export const DEFAULT_SALE_SPECIAL_RESPONSE_LINES = {
  buyerLeaves: 'Bu görüşmeyi burada bitirelim. Aracı almayacağım.',
  misleading: 'Gördüğüm kayıt söylediklerinle uyuşmuyor. Bunu açıklar mısın?',
  newEvidence: 'Kayıtları gördüm. Şimdi daha net konuşabiliriz.',
};

function variation(sessionId: string, topic: SaleTopic): number {
  let hash = 2166136261;
  for (const character of `${sessionId}:${topic}:sale-dialogue-v1`)
    hash = Math.imul(hash ^ character.charCodeAt(0), 16777619) >>> 0;
  return hash % 2;
}

export function saleOpening(buyer: SaleBuyer, sessionId: string, openingLines?: Record<SaleBuyer, string>,
  topicQuestions?: Record<SaleTopic, string[]>) {
  const authored = (openingLines ?? DEFAULT_SALE_BUYER_OPENING_LINES)[buyer];
  return { speech: legacyOpening[authored] === buyer ? DEFAULT_SALE_BUYER_OPENING_LINES[buyer] : authored,
    question: saleTopicQuestion('opening', sessionId, topicQuestions),
    expression: 'neutral' as SaleExpression };
}

export function saleTopicQuestion(topic: SaleTopic, sessionId: string,
  topicQuestions?: Record<SaleTopic, string[]>, visit = 0): string {
  const lines = (topicQuestions ?? questions)[topic];
  const selected = lines[(variation(sessionId, topic) + visit) % lines.length];
  return legacyQuestions[selected] ?? selected;
}

export function salePlayerText(topic: SaleTopic, reply: SaleReply, claim: BrokerageSaleClaim): string {
  if (reply === 'deny') return {
    opening: 'Aracı daha ayrıntılı konuşmak istemiyorum.', mileage: 'Kilometre konusunda daha fazla bilgi vermek istemiyorum.',
    body: 'Kaportayı bu kadar konuşmak istemiyorum.', damage: 'Hasar geçmişine girmek istemiyorum.',
    mechanical: 'Mekanik durum hakkında başka bir şey söylemek istemiyorum.',
    evidence: 'Şu an kayıt göstermek istemiyorum.',
  }[topic];
  if (reply === 'show_record') return 'İstersen kayıtları birlikte inceleyelim.';
  if (topic === 'opening') return reply === 'selective'
    ? 'Aracı elden çıkarıyorum, fiyatı konuşabiliriz.' : 'Bildiklerimi açıkça anlatayım, sonra fiyatı konuşuruz.';
  if (reply === 'selective') return {
    mileage: 'Kilometreye çok takılmayalım, araç günlük kullanıldı.',
    body: 'Kaportada ufak tefek işlem var, ayrıntısına sonra bakarız.',
    damage: 'Eski hasarları bir kenara bırakalım, aracın şu anki haline bakalım.',
    mechanical: 'Bende günlük kullanımda işini gördü.',
    evidence: 'Kayıtları sonra da inceleyebiliriz.',
  }[topic];
  if (topic === 'mileage') return claim.mileage === null ? 'Kilometreyi kesin bilmiyorum.'
    : `Kilometre ${claim.mileage.toLocaleString('tr-TR')} km. Bildiğim rakam bu.`;
  if (topic === 'body') {
    const labels = (value: string[]) => value.map(part => vehiclePartLabel(part)).join(', ');
    const paint = claim.paintedParts === null ? 'boya durumundan emin değilim'
      : claim.paintedParts.length ? `${labels(claim.paintedParts)} boyalı` : 'boyalı yok';
    const replaced = claim.replacedParts === null ? 'değişen parçaları bilmiyorum'
      : claim.replacedParts.length ? `${labels(claim.replacedParts)} değişmiş` : 'değişen yok';
    const damaged = claim.damagedParts === null ? 'hasarlı parçaları bilmiyorum'
      : claim.damagedParts.length ? `${labels(claim.damagedParts)} hasarlı` : 'hasarlı parça yok';
    return `Bildiğim kadarıyla ${paint}; ${replaced}; ${damaged}.`;
  }
  if (topic === 'damage') {
    const damage = { none: 'yok', light: 'hafif', medium: 'orta', heavy: 'ağır', total_loss: 'pert' };
    const structure = { intact: 'sağlam', repaired: 'onarılmış', damaged: 'hasarlı' };
    const airbag = { original: 'orijinal', replaced: 'değişmiş', repaired: 'onarılmış', deployed: 'açılmış' };
    const history = claim.damageClass === null ? 'Hasar geçmişini net bilmiyorum'
      : claim.damageClass === 'none' ? 'Bildiğim bir hasar yok'
        : `Bildiğim hasar durumu ${damage[claim.damageClass]}`;
    const chassis = claim.structuralCondition === null ? 'şasiden emin değilim'
      : `şasi ${structure[claim.structuralCondition]}`;
    const airbagState = claim.airbagStatus === null ? 'hava yastığından emin değilim'
      : `hava yastığı ${airbag[claim.airbagStatus as keyof typeof airbag] ?? claim.airbagStatus}`;
    return `${history}. ${chassis}; ${airbagState}.`;
  }
  if (topic === 'mechanical') return `Motor durumu ${claim.enginePercent === null ? 'bende net değil' : `%${claim.enginePercent}`}, şanzıman ${claim.transmissionPercent === null ? 'bende net değil' : `%${claim.transmissionPercent}`}.`;
  return 'Şu anda gösterebileceğim bir kayıt yok.';
}

export function saleTopicAssessment(topic: SaleTopic, fields: Record<keyof BrokerageSaleClaim, ClaimAssessment>): ClaimAssessment {
  if (topic === 'opening' || topic === 'evidence') return 'unverifiable';
  const ratings = topicField[topic].map(field => fields[field]);
  if (ratings.includes('misleading')) return 'misleading';
  if (ratings.includes('incomplete')) return 'incomplete';
  if (ratings.includes('unverifiable')) return 'unverifiable';
  return 'truthful';
}

export function saleTopicHasUnknown(topic: SaleTopic, claim: BrokerageSaleClaim): boolean {
  if (topic === 'opening' || topic === 'evidence') return false;
  return topicField[topic].some(field => claim[field] === null);
}

export function saleBuyerResponse(input: { buyer: SaleBuyer; topic: SaleTopic;
  reply: SaleReply; observedAssessment: ClaimAssessment; repeats: number; newEvidence: boolean;
  trust: number; patience: number }, responseLines?: Record<SaleBuyer, SaleBuyerResponseLines>,
  specialLines = DEFAULT_SALE_SPECIAL_RESPONSE_LINES): { speech: string; expression: SaleExpression;
    trust: number; patience: number; buyerLeaves: boolean } {
  const p = personality[input.buyer];
  const lines = (responseLines ?? DEFAULT_SALE_BUYER_RESPONSE_LINES)[input.buyer];
  const repeats = input.newEvidence ? 0 : input.repeats;
  const doubt = input.observedAssessment === 'misleading' ? p.doubt
    : input.observedAssessment === 'incomplete' ? Math.ceil(p.doubt / 2) : 0;
  const trustChange = input.observedAssessment === 'misleading' ? -doubt
    : input.reply === 'show_record' && input.newEvidence ? 9
    : input.observedAssessment === 'truthful' && input.reply === 'honest' ? 4
      : input.reply === 'deny' ? -6 - doubt : input.reply === 'selective' ? -3 - doubt : -doubt;
  const patienceLoss = repeats >= 3 ? 38 + p.patience
    : repeats === 2 ? 20 + p.patience : repeats === 1 ? 7 + p.patience
      : input.reply === 'deny' ? 10 : 3;
  const trust = Math.max(0, Math.min(100, input.trust + trustChange));
  const patience = Math.max(0, Math.min(100, input.patience - patienceLoss));
  const buyerLeaves = patience === 0 || (repeats >= 3 && input.buyer === 'emre');
  const expression: SaleExpression = buyerLeaves || repeats >= 2 ? 'angry'
    : repeats === 1 || input.observedAssessment === 'misleading' || input.reply === 'deny' ? 'skeptical'
      : input.reply === 'show_record' && input.newEvidence ? 'pleased' : 'neutral';
  const responseKind = input.observedAssessment === 'incomplete' ? 'vague'
    : input.observedAssessment === 'unverifiable' ? 'uncertain' : 'clear';
  const baseSpeech = lines[responseKind];
  const contextualSpeech = baseSpeech === DEFAULT_SALE_BUYER_RESPONSE_LINES[input.buyer][responseKind]
    ? `${baseSpeech} ${topicFollowup[input.topic][responseKind]}` : baseSpeech;
  const speech = buyerLeaves ? specialLines.buyerLeaves
    : repeats >= 2 ? lines.angry : repeats === 1 ? lines.repeated
      : input.observedAssessment === 'misleading' ? specialLines.misleading
        : input.reply === 'show_record' && input.newEvidence ? specialLines.newEvidence
          : contextualSpeech;
  return { speech, expression, trust, patience, buyerLeaves };
}

const priceText = (amount: number) => `${amount.toLocaleString('tr-TR')} lira`;

export function saleOpeningOfferText(buyer: SaleBuyer, amount: number): string {
  const price = priceText(amount);
  return ({
    emre: `Hızlıca karar vereceksem ${price} teklif ederim.`,
    kemal: `Aracı beğendim. Benim teklifim ${price}.`,
    murat: `Gördüğüm duruma göre ${price} teklif edebilirim.`,
    selim: `Galeri hesabıyla ${price} verebilirim.`,
    hasan: `İçime sindiği kadarıyla ${price} teklif edeyim.`,
    orhan: `Bütçemden ${price} ayırabilirim.`,
  } satisfies Record<SaleBuyer, string>)[buyer];
}

export function saleCounterText(buyer: SaleBuyer, outcome: 'countered' | 'agreed' | 'buyer_left',
  amount: number): string {
  if (outcome === 'agreed') return `Peki, ${priceText(amount)} olur. Anlaştık.`;
  if (outcome === 'buyer_left') return ({
    emre: 'Bu rakam bana uymuyor. Daha fazla uzatmayalım.',
    kemal: 'Aracı beğendim ama bu fiyatta anlaşamayacağız.',
    murat: 'Bu tutarı aracın durumuyla bağdaştıramıyorum. Ben çekileyim.',
    selim: 'Bu rakamla galeri hesabım tutmuyor. Ben almayayım.',
    hasan: 'Olmadı, ikimizi de zorlamayalım.',
    orhan: 'Bütçemi aşamam. Bu alışverişi burada bırakalım.',
  } satisfies Record<SaleBuyer, string>)[buyer];
  return `O rakama çıkamam. ${priceText(amount)} teklif edebilirim.`;
}

export function saleOfferAcceptedText(amount: number): string {
  return `${priceText(amount)} üzerinde anlaştık.`;
}
