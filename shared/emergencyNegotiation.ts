// Keep legacy choices for installed clients until their next app update.
export const negotiationChoices = {
  modest: { percent: 3, chance: 0.7, minSeconds: 4, maxSeconds: 8 },
  bold: { percent: 7, chance: 0.3, minSeconds: 8, maxSeconds: 15 },
  five: { percent: 5, chance: 0.65, minSeconds: 4, maxSeconds: 8 },
  ten: { percent: 10, chance: 0.4, minSeconds: 8, maxSeconds: 15 },
  fifteen: { percent: 15, chance: 0.18, minSeconds: 13, maxSeconds: 24 },
} as const;

export type NegotiationChoice = keyof typeof negotiationChoices;
export const currentNegotiationChoices = ['five', 'ten', 'fifteen'] as const;
