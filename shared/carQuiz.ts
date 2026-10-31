export const CAR_QUIZ_QUESTIONS = 5;
export const CAR_QUIZ_MAX_RUNS = 3;
export const CAR_QUIZ_CORRECT_CASH = 2_000;
export const CAR_QUIZ_HARD_CASH = 4_000;
export const CAR_QUIZ_DAY_MS = 86_400_000;

export function carQuizDay(now: number) {
  const dayKey = new Date(now + 3 * 3_600_000).toISOString().slice(0, 10);
  const startsAt = Date.parse(`${dayKey}T00:00:00+03:00`);
  return { dayKey, startsAt, endsAt: startsAt + CAR_QUIZ_DAY_MS };
}
