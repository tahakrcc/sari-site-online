import { v } from 'convex/values';

// Fixed-size arrays are validated by the publisher/start handlers (15/5/3; legacy active sessions may have 4 options).
export const quizQuestion = v.object({
  kind: v.optional(v.union(v.literal('vehicle'), v.literal('model'))), prompt: v.optional(v.string()), rewardCash: v.optional(v.number()),
  storageId: v.id('_storage'), slug: v.string(), options: v.array(v.string()), correctOption: v.number(),
});
export const quizAnswer = v.object({
  questionIndex: v.number(), optionIndex: v.number(), correct: v.boolean(), cash: v.number(), correctLabel: v.string(),
});
export const quizView = v.object({
  sessionId: v.id('carQuizSessions'), dayKey: v.string(), run: v.number(),
  status: v.union(v.literal('active'), v.literal('completed'), v.literal('expired')),
  expiresAt: v.number(), earnedCash: v.number(), answers: v.array(quizAnswer),
  nextModelUrl: v.optional(v.union(v.string(), v.null())),
  question: v.union(v.null(), v.object({ kind: v.optional(v.union(v.literal('vehicle'), v.literal('model'))), prompt: v.optional(v.string()), rewardCash: v.optional(v.number()), index: v.number(), options: v.array(v.string()), modelUrl: v.union(v.string(), v.null()) })),
});
