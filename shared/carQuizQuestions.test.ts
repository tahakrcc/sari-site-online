import { describe, expect, it } from 'vitest';
import { buildQuizQuestions, quizCatalog } from './carQuizQuestions';

describe('category-aware quiz choices', () => {
  it('keeps every catalog question within its category and has exactly one matching answer', () => {
    for (const model of quizCatalog) {
      const sameCategory = quizCatalog.filter(item => item.category === model.category);
      if (sameCategory.length < 3) continue;
      const question = buildQuizQuestions([model])[0];
      expect(question.options).toHaveLength(3);
      expect(new Set(question.options).size).toBe(3);
      for (const option of question.options) {
        expect(sameCategory.some(peer => question.kind === 'model'
          ? peer.brand === model.brand && peer.model === option
          : `${peer.brand} ${peer.model}` === option)).toBe(true);
      }
      expect(question.options[question.correctOption]).toBe(question.kind === 'model' ? model.model : `${model.brand} ${model.model}`);
    }
  });
  it('uses three normal and two model questions per eligible run, worth 14000 total', () => {
    const selected = Array.from({ length: 15 }, (_, index) => ({ slug: String(index), brand: 'Test', model: `Model ${index}`, category: 'automobile', bodyType: 'Sedan' }));
    const questions = buildQuizQuestions(selected, selected);
    for (let offset = 0; offset < 15; offset += 5) {
      const run = questions.slice(offset, offset + 5);
      expect(run.filter(q => q.kind === 'model')).toHaveLength(2);
      expect(run.filter(q => q.kind === 'vehicle')).toHaveLength(3);
      expect(run.reduce((total, q) => total + q.rewardCash, 0)).toBe(14000);
    }
  });
  it('falls back to a normal question for a sparse brand, never another category', () => {
    const catalog = ['One', 'Two', 'Three'].map((brand, i) => ({ slug: String(i), brand, model: 'Unique', category: 'motorcycle', bodyType: 'Road' }));
    const [question] = buildQuizQuestions([catalog[0]], catalog);
    expect(question.kind).toBe('vehicle'); expect(question.rewardCash).toBe(2000);
    expect(() => buildQuizQuestions([catalog[0]], catalog.slice(0, 2))).toThrow('üç farklı');
  });
  it('excludes ambiguous 3D assets and repeated brand/model identities from the pool', () => {
    expect(new Set(quizCatalog.map(q => q.slug)).size).toBe(quizCatalog.length);
    expect(new Set(quizCatalog.map(q => `${q.brand}:${q.model}`)).size).toBe(quizCatalog.length);
  });
});
