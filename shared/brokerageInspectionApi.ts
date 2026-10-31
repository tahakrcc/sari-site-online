import { makeFunctionReference, type ApiFromModules, type FunctionArgs, type FunctionReturnType } from 'convex/server';
import type * as brokerageInspections from '../convex/brokerageInspections';
type API=ApiFromModules<{brokerageInspections:typeof brokerageInspections}>['brokerageInspections'];
export const brokerageInspectionApi={
 vehicleReports:makeFunctionReference<'query',FunctionArgs<API['vehicleReports']>,FunctionReturnType<API['vehicleReports']>>('brokerageInspections:vehicleReports'),
 quote:makeFunctionReference<'query',FunctionArgs<API['quote']>,FunctionReturnType<API['quote']>>('brokerageInspections:quote'),
 start:makeFunctionReference<'mutation',FunctionArgs<API['start']>,FunctionReturnType<API['start']>>('brokerageInspections:start'),
 resume:makeFunctionReference<'mutation',FunctionArgs<API['resume']>,FunctionReturnType<API['resume']>>('brokerageInspections:resume'),
 reports:makeFunctionReference<'query',FunctionArgs<API['reports']>,FunctionReturnType<API['reports']>>('brokerageInspections:reports'),
};
export type BrokerageInspectionKind=FunctionArgs<API['quote']>['kind'];
