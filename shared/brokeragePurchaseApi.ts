import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type * as brokeragePurchases from '../convex/brokeragePurchases';
type API=ApiFromModules<{brokeragePurchases:typeof brokeragePurchases}>['brokeragePurchases'];
export const brokeragePurchaseApi={
 readiness:makeFunctionReference<'query',FunctionArgs<API['readiness']>,FunctionReturnType<API['readiness']>>('brokeragePurchases:readiness'),
 purchase:makeFunctionReference<'mutation',FunctionArgs<API['purchase']>,FunctionReturnType<API['purchase']>>('brokeragePurchases:purchase'),
};
