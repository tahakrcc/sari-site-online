type Identity = { candidateId?: string; model3d?: string; visualKey?: string };
type Encounter = Identity & { foundAt?: number; conversationStartedAt?: number };

// Inputs are newest first, bounded by the caller. Unrevealed searches do not
// teach the selector about a hidden car. Weights never reach zero (small pools).
export function brokerageVarietyWeight(baseWeight: number, candidate: Identity, history: readonly Encounter[]) {
  const recent = history.filter(row => row.foundAt !== undefined || row.conversationStartedAt !== undefined).slice(0, 5);
  const recency = [8, 4, 2, 1, 1];
  let penalty = 0;
  recent.forEach((row, index) => {
    const similarity = candidate.candidateId && candidate.candidateId === row.candidateId ? 3
      : candidate.model3d && candidate.model3d === row.model3d ? 2
        : candidate.visualKey && candidate.visualKey === row.visualKey ? 1 : 0;
    penalty += similarity * recency[index];
  });
  return baseWeight / (1 + penalty);
}
