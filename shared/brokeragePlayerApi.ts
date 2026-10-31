import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type * as brokerage from '../convex/brokerage';

type API = ApiFromModules<{ brokerage: typeof brokerage }>['brokerage'];
export const brokeragePlayerApi = {
  session: makeFunctionReference<'query', FunctionArgs<API['session']>, FunctionReturnType<API['session']>>('brokerage:session'),
  history: makeFunctionReference<'query', FunctionArgs<API['history']>, FunctionReturnType<API['history']>>('brokerage:history'),
  current: makeFunctionReference<'query', FunctionArgs<API['current']>, FunctionReturnType<API['current']>>('brokerage:current'),
  start: makeFunctionReference<'mutation', FunctionArgs<API['start']>, FunctionReturnType<API['start']>>('brokerage:start'),
  resume: makeFunctionReference<'mutation', FunctionArgs<API['resume']>, FunctionReturnType<API['resume']>>('brokerage:resume'),
  cancel: makeFunctionReference<'mutation', FunctionArgs<API['cancel']>, FunctionReturnType<API['cancel']>>('brokerage:cancel'),
};
export type BrokerageCurrent = FunctionReturnType<API['current']>;
export type BrokerageStartResult = FunctionReturnType<API['start']>;
