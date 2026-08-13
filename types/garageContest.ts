export type GarageContestEntry = { id: string; playerId: string; playerName: string; galleryName: string; showcaseVehicleIds: string[]; baseVoteCount: number; joinedAt: string };
export type GarageContestVote = { id: string; weekKey: string; entryId: string; voterId: string; createdAt: string };
export type GarageContestResult = { weekKey: string; winnerPlayerId: string; winnerName: string; galleryName: string; voteCount: number; vehicleId: string; finalizedAt: string };
export type GarageContestAward = { weekKey: string; rank: number; title: string; expiresAt: string };
