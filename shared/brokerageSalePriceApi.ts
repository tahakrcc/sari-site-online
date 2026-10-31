import { makeFunctionReference } from 'convex/server';
import type { Id } from '../convex/_generated/dataModel';

type Price = { round: number; action: 'open' | 'counter' | 'accept'; sellerPrice: number | null;
  buyerPrice: number; patience: number; outcome: 'open' | 'countered' | 'agreed' | 'buyer_left';
  buyerText: string; createdAt: number };
type Base = { sessionId: Id<'brokerageSaleSessions'>; expectedRevision: number; requestId: string };

export const brokerageSalePriceApi = {
  current: makeFunctionReference<'query', { sessionId: Id<'brokerageSaleSessions'> }, Price | null>('brokerageSales:currentPrice'),
  open: makeFunctionReference<'mutation', Base, Price>('brokerageSales:openPrice'),
  counter: makeFunctionReference<'mutation', Base & { sellerPrice: number }, Price>('brokerageSales:counterPrice'),
  accept: makeFunctionReference<'mutation', Base, Price>('brokerageSales:acceptPrice'),
};
