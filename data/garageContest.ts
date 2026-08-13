import { GarageContestEntry, GarageContestResult } from '@/types/garageContest';

export function getContestWeek(date = new Date()) {
  const day = date.getDay() || 7;
  const starts = new Date(date); starts.setHours(0, 0, 0, 0); starts.setDate(starts.getDate() - day + 1);
  const ends = new Date(starts); ends.setDate(ends.getDate() + 7);
  const weekKey = `${starts.getFullYear()}-${String(starts.getMonth() + 1).padStart(2, '0')}-${String(starts.getDate()).padStart(2, '0')}`;
  return { weekKey, startsAt: starts.toISOString(), endsAt: ends.toISOString() };
}

export function seedContestEntries(now = new Date()): GarageContestEntry[] {
  const joinedAt = getContestWeek(now).startsAt;
  return [
    { id: 'contest-keskin', playerId: 'player-keskin-011', playerName: 'Keskin Garage', galleryName: 'Keskin Heritage', showcaseVehicleIds: ['SSO-A82F-7821'], baseVoteCount: 48, joinedAt },
    { id: 'contest-mert', playerId: 'player-mert-004', playerName: 'MertOto', galleryName: 'MertOto Selection', showcaseVehicleIds: ['SSO-C19K-4410'], baseVoteCount: 36, joinedAt },
    { id: 'contest-sari', playerId: 'player-sari-016', playerName: 'Sarı Garaj', galleryName: 'Sarı Garaj', showcaseVehicleIds: ['SSO-P04V-9632'], baseVoteCount: 29, joinedAt },
  ];
}

export const previousGarageWinner: GarageContestResult = { weekKey: '2026-08-03', winnerPlayerId: 'player-keskin-011', winnerName: 'Keskin Garage', galleryName: 'Keskin Heritage', voteCount: 126, vehicleId: 'SSO-A82F-7821', finalizedAt: '2026-08-10T00:00:00Z' };
