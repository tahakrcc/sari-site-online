import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type * as brokerageNegotiation from '../convex/brokerageNegotiation';

type API = ApiFromModules<{ brokerageNegotiation: typeof brokerageNegotiation }>['brokerageNegotiation'];
export const brokerageNegotiationApi = {
 appealInspection: makeFunctionReference<'mutation', FunctionArgs<API['appealInspection']>, FunctionReturnType<API['appealInspection']>>('brokerageNegotiation:appealInspection'),
 beginConversation: makeFunctionReference<'mutation', FunctionArgs<API['beginConversation']>, FunctionReturnType<API['beginConversation']>>('brokerageNegotiation:beginConversation'),
 selectChoice: makeFunctionReference<'mutation', FunctionArgs<API['selectChoice']>, FunctionReturnType<API['selectChoice']>>('brokerageNegotiation:selectChoice'),
 offer: makeFunctionReference<'mutation', FunctionArgs<API['offer']>, FunctionReturnType<API['offer']>>('brokerageNegotiation:offer'),
 history: makeFunctionReference<'query', FunctionArgs<API['history']>, FunctionReturnType<API['history']>>('brokerageNegotiation:history'),
};
export type BrokerageNegotiationResult = FunctionReturnType<API['offer']>;
export type BrokerageNegotiationHistory = FunctionReturnType<API['history']>;
