import { usePresence } from '@convex-dev/presence/react-native';
import { api } from '@/convex/_generated/api';

export function AuctionPresence({ auctionId, playerId }: { auctionId: string; playerId: string }) {
  usePresence(api.presence, auctionId, playerId);
  return null;
}
