import type { ApiFromModules } from 'convex/server';
import type * as brokerageCampaignAdmin from '../convex/brokerageCampaignAdmin';
export type BrokerageCampaignApi=ApiFromModules<{brokerageCampaignAdmin:typeof brokerageCampaignAdmin}>['brokerageCampaignAdmin'];
