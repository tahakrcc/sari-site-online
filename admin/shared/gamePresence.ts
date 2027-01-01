// Presence expires sessions after 2.5 missed intervals.
export const GAME_HEARTBEAT_MS = 20_000;

export function onlinePlayerLabel(result: { count: number; truncated: boolean }) {
  return `${result.count.toLocaleString('tr-TR')}${result.truncated ? '+' : ''} oyuncu çevrimiçi`;
}
