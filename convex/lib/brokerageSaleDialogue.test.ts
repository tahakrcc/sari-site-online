import { describe, expect, it } from 'vitest';
import type { BrokerageSaleClaim, ClaimAssessment } from './brokerageSaleClaims';
import { saleBuyerResponse, saleOpening, salePlayerText, saleTopicAssessment, saleTopicQuestion,
  saleOpeningOfferText, saleCounterText, saleOfferAcceptedText,
  DEFAULT_SALE_BUYER_OPENING_LINES, DEFAULT_SALE_SPECIAL_RESPONSE_LINES, type SaleBuyer } from './brokerageSaleDialogue';

const buyers: SaleBuyer[] = ['emre', 'kemal', 'murat', 'selim', 'hasan', 'orhan'];
const fields = Object.fromEntries([
  'mileage', 'damageClass', 'paintedParts', 'replacedParts', 'damagedParts',
  'structuralCondition', 'airbagStatus', 'enginePercent', 'transmissionPercent',
].map(key => [key, 'truthful'])) as Record<keyof BrokerageSaleClaim, ClaimAssessment>;

describe('NPC buyer dialogue model', () => {
  it('gives each buyer a distinct opening and stable, relevant question', () => {
    expect(new Set(buyers.map(buyer => saleOpening(buyer, 'session-1').speech)).size).toBe(6);
    expect(saleTopicQuestion('mileage', 'session-1')).toBe(saleTopicQuestion('mileage', 'session-1'));
    expect(saleTopicQuestion('damage', 'session-1')).toMatch(/Kaza|Hasar/);
  });

  it('changes the question on the second pass and reacts to the subject being discussed', () => {
    expect(saleTopicQuestion('body', 'session-1', undefined, 1))
      .not.toBe(saleTopicQuestion('body', 'session-1', undefined, 0));
    const mileage = saleBuyerResponse({ buyer: 'murat', topic: 'mileage', reply: 'honest',
      observedAssessment: 'truthful', repeats: 0, newEvidence: false, trust: 50, patience: 80 });
    const body = saleBuyerResponse({ buyer: 'murat', topic: 'body', reply: 'honest',
      observedAssessment: 'truthful', repeats: 0, newEvidence: false, trust: 50, patience: 80 });
    expect(mileage.speech).toContain('Kilometre');
    expect(body.speech).toContain('İşlem gören');
    expect(mileage.speech).not.toBe(body.speech);
  });

  it('puts only the public offer in the buyer’s price dialogue', () => {
    expect(saleOpeningOfferText('selim', 675_000)).toContain('675.000');
    expect(saleCounterText('murat', 'countered', 700_000)).toContain('700.000');
    expect(saleCounterText('murat', 'agreed', 700_000)).toContain('700.000');
    expect(saleOfferAcceptedText(700_000)).toContain('700.000');
    expect(saleCounterText('hasan', 'buyer_left', 700_000)).not.toContain('700.000');
  });

  it('uses a versioned opening line without changing other buyers', () => {
    const defaults = Object.fromEntries(buyers.map(buyer => [buyer,
      saleOpening(buyer, 'session-1').speech])) as Record<SaleBuyer, string>;
    const edited = saleOpening('murat', 'session-1', { ...defaults,
      murat: 'Aracın bakım kayıtlarını önce inceleyelim.' });
    expect(edited.speech).toBe('Aracın bakım kayıtlarını önce inceleyelim.');
    expect(edited.question).toBe(saleOpening('murat', 'session-1').question);
    const older = saleOpening('murat', 'session-1', { ...defaults,
      murat: 'Aracın mekanik ve kaporta durumuna bakarak konuşalım.' });
    expect(older.speech).toBe(DEFAULT_SALE_BUYER_OPENING_LINES.murat);
  });

  it('uses only fields relevant to the current topic', () => {
    expect(saleTopicAssessment('body', { ...fields, damageClass: 'misleading' })).toBe('truthful');
    expect(saleTopicAssessment('body', { ...fields, replacedParts: 'incomplete' })).toBe('incomplete');
    expect(saleTopicAssessment('body', { ...fields, damagedParts: 'misleading' })).toBe('misleading');
  });

  it('makes a selective answer omit details and gives buyers distinct reactions', () => {
    const claim = { mileage: 140_000, damageClass: 'heavy' as const, paintedParts: ['hood'],
      replacedParts: ['door'], damagedParts: [], structuralCondition: null,
      airbagStatus: null, enginePercent: 70, transmissionPercent: 75 };
    expect(salePlayerText('body', 'honest', claim)).toContain('door');
    expect(salePlayerText('body', 'selective', claim)).not.toContain('door');
    const replies = buyers.map(buyer => saleBuyerResponse({ buyer, topic: 'body', reply: 'selective',
      observedAssessment: 'incomplete', repeats: 0, newEvidence: false,
      trust: 50, patience: 80 }).speech);
    expect(new Set(replies).size).toBe(6);
  });

  it.each(buyers)('%s changes expression and patience when the same subject repeats', buyer => {
    const base = { buyer, topic: 'body' as const, reply: 'honest' as const,
      observedAssessment: 'truthful' as const, newEvidence: false, trust: 50, patience: 80 };
    const first = saleBuyerResponse({ ...base, repeats: 0 });
    const second = saleBuyerResponse({ ...base, repeats: 1 });
    const third = saleBuyerResponse({ ...base, repeats: 2 });
    expect(first.expression).toBe('neutral');
    expect(second.expression).toBe('skeptical');
    expect(third.expression).toBe('angry');
    expect(first.patience).toBeGreaterThan(second.patience);
    expect(second.patience).toBeGreaterThan(third.patience);
  });

  it('treats new evidence as progress rather than repeating the old answer', () => {
    const base = { buyer: 'murat' as const, topic: 'damage' as const,
      reply: 'show_record' as const, observedAssessment: 'truthful' as const,
      repeats: 2, trust: 50, patience: 80 };
    const withEvidence = saleBuyerResponse({ ...base, newEvidence: true });
    const repeated = saleBuyerResponse({ ...base, newEvidence: false });
    expect(withEvidence.expression).toBe('pleased');
    expect(withEvidence.trust).toBeGreaterThan(repeated.trust);
    expect(withEvidence.patience).toBeGreaterThan(repeated.patience);
  });
  it('uses edited special copy without changing evidence, trust or exit decisions', () => {
    const base = { buyer: 'murat' as const, topic: 'damage' as const,
      reply: 'show_record' as const, observedAssessment: 'truthful' as const,
      repeats: 0, newEvidence: true, trust: 50, patience: 80 };
    const original = saleBuyerResponse(base);
    const edited = saleBuyerResponse(base, undefined, { ...DEFAULT_SALE_SPECIAL_RESPONSE_LINES,
      newEvidence: 'Belgeyi gördüm, konuşmaya devam edelim.' });
    expect(edited.speech).toBe('Belgeyi gördüm, konuşmaya devam edelim.');
    expect({ trust: edited.trust, patience: edited.patience, expression: edited.expression,
      buyerLeaves: edited.buyerLeaves }).toEqual({ trust: original.trust,
      patience: original.patience, expression: original.expression, buyerLeaves: original.buyerLeaves });
  });
});
