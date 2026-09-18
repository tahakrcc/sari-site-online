import { SvgXml } from 'react-native-svg';

import { leagueBadgeXml } from '@/data/leagueBadges';
import type { WeeklyLeague } from '@/shared/weeklyLeaderboard';

// Haftalık lig rozetini (metalik kalkan amblemi) çizer. Kaynak XML data/leagueBadges'tan
// gelir. Kalkan orantısı 64:72 olduğu için yükseklik genişlikten biraz yüksektir.
export function LeagueEmblem({ league, size = 28 }: { league: WeeklyLeague; size?: number }) {
  return <SvgXml xml={leagueBadgeXml(league)} width={size} height={(size * 72) / 64} />;
}
