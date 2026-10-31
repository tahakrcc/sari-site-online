import { vehicleCatalog } from '../data/catalog';
import { CAR_QUIZ_CORRECT_CASH, CAR_QUIZ_HARD_CASH, CAR_QUIZ_QUESTIONS } from './carQuiz';

export type QuizModelChoice = { slug: string; brand: string; model: string; category: string; bodyType: string };
const source = vehicleCatalog.flatMap(brand => brand.models.map(model => ({
  slug: model.model3d, brand: brand.name, model: model.name, category: model.category, bodyType: model.bodyType,
})));
// Ambiguous assets and duplicate model names must never create two valid choices.
export const quizCatalog = source.filter(item => source.filter(other => other.slug === item.slug).length === 1
  && source.filter(other => other.brand === item.brand && other.model === item.model).length === 1);
export function shuffleQuiz<T>(values: T[]): T[] {
  const result = [...values];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function quizPeers(item: QuizModelChoice, catalog: QuizModelChoice[] = quizCatalog) {
  return catalog.filter(other => other.category === item.category && other.slug !== item.slug
    && !(other.brand === item.brand && other.model === item.model));
}
export function canAskModel(item: QuizModelChoice, catalog: QuizModelChoice[] = quizCatalog) {
  return quizPeers(item, catalog).filter(other => other.brand === item.brand).length >= 2;
}
export function buildQuizQuestions<T extends { slug: string }>(selected: T[], catalog: QuizModelChoice[] = quizCatalog) {
  const models = selected.map(item => {
    const model = catalog.find(candidate => candidate.slug === item.slug);
    if (!model || quizPeers(model, catalog).length < 2) throw new Error('Aynı kategoride üç farklı model gerekli.');
    return model;
  });
  const hardIndices = new Set<number>();
  for (let start = 0; start < models.length; start += CAR_QUIZ_QUESTIONS) {
    // Finish each run with up to two harder questions; sparse brands fall back safely.
    const eligible = models.slice(start, start + CAR_QUIZ_QUESTIONS)
      .flatMap((model, index) => canAskModel(model, catalog) ? [start + index] : []);
    eligible.slice(-2).forEach(index => hardIndices.add(index));
  }
  return selected.map((item, index) => {
    const model = models[index];
    const hard = hardIndices.has(index);
    const peers = quizPeers(model, catalog).filter(other => !hard || other.brand === model.brand);
    // Prefer similar body styles, but never cross the vehicle category.
    const distractors = [...shuffleQuiz(peers.filter(other => other.bodyType === model.bodyType)),
      ...shuffleQuiz(peers.filter(other => other.bodyType !== model.bodyType))].slice(0, 2);
    const label = (choice: QuizModelChoice) => hard ? choice.model : `${choice.brand} ${choice.model}`;
    const options = shuffleQuiz([label(model), ...distractors.map(label)]);
    return { ...item, kind: hard ? 'model' as const : 'vehicle' as const,
      prompt: hard ? `Bu ${model.brand} hangi model?` : 'Bu araç hangisi?',
      rewardCash: hard ? CAR_QUIZ_HARD_CASH : CAR_QUIZ_CORRECT_CASH,
      options, correctOption: options.indexOf(label(model)) };
  });
}
