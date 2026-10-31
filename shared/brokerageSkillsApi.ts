import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type * as brokerageSkills from '../convex/brokerageSkills';
type API=ApiFromModules<{brokerageSkills:typeof brokerageSkills}>['brokerageSkills'];
export const brokerageSkillsApi={
 current:makeFunctionReference<'query',FunctionArgs<API['current']>,FunctionReturnType<API['current']>>('brokerageSkills:current'),
 upgrade:makeFunctionReference<'mutation',FunctionArgs<API['upgrade']>,FunctionReturnType<API['upgrade']>>('brokerageSkills:upgrade'),
};
