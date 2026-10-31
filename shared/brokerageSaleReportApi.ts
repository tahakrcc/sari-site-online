import { makeFunctionReference } from 'convex/server';
import type { Id } from '../convex/_generated/dataModel';

type SaleReport = { id: Id<'brokerageSaleSelfReports'>; fee: number; claimRevision: number;
  observed: string[]; contradictions: string[]; unresolved: string[]; createdAt: number };

export const brokerageSaleReportApi = {
  quote: makeFunctionReference<'query', { sessionId: Id<'brokerageSaleSessions'> },
    { sessionRevision: number; fee: number; available: boolean; report: SaleReport | null }>('brokerageSaleReports:quote'),
  prepare: makeFunctionReference<'mutation', { sessionId: Id<'brokerageSaleSessions'>;
    expectedRevision: number; requestId: string; quotedFee: number; confirmed: true },
    { report: SaleReport; sessionRevision: number; replayed: boolean }>('brokerageSaleReports:prepare'),
};
