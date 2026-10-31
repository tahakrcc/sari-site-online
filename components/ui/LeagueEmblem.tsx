import { Image } from 'react-native';
import { LEAGUE_ART } from '@/data/badgeVisuals';
import type { WeeklyLeague } from '@/shared/weeklyLeaderboard';

export function LeagueEmblem({ league, size = 28 }: { league: WeeklyLeague; size?: number }) {
  return <Image source={LEAGUE_ART[league]} style={{ width: size, height: size }} resizeMode="contain" />;
}
