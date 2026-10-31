import type { Id } from '@/convex/_generated/dataModel';

export type ConversationCommand = {
 sessionId: Id<'brokerageSessions'>;
 expectedRevision: number;
} & ({kind:'begin'} | {kind:'appeal'} | {kind:'choice'; choiceId:string} | {kind:'offer'; amount:number});
export type ConversationRequest = ConversationCommand & {requestId:string};

/** Accept digits only; currency/grouping formatting belongs outside the editable value. */
export function parseBrokerageOffer(text: string): number | null {
 const trimmed = text.trim();
 if (!/^[0-9]+$/.test(trimmed)) return null;
 const amount = Number(trimmed);
 return Number.isSafeInteger(amount) && amount > 0 ? amount : null;
}

/** One explicit action at a time. A failed request keeps its identity for explicit retry. */
export function createConversationDispatcher<Result>(options: {
 makeRequestId:()=>string;
 online:()=>boolean;
 send:(request:ConversationRequest)=>Promise<Result>;
}) {
 let disposed=false;
 let pending:ConversationRequest|null=null;
 let flight:Promise<Result>|null=null;
 const key=(command:ConversationCommand)=>JSON.stringify([command.sessionId,command.expectedRevision,command.kind,
  command.kind==='choice'?command.choiceId:command.kind==='offer'?command.amount:null]);
 function run(command:ConversationCommand):Promise<Result> {
  if(disposed) return Promise.reject(new Error('BROKERAGE_CLIENT_CLOSED'));
  if(!options.online()) return Promise.reject(new Error('BROKERAGE_OFFLINE'));
  if(!Number.isSafeInteger(command.expectedRevision)||command.expectedRevision<0) return Promise.reject(new Error('BROKERAGE_INVALID_REVISION'));
  if(command.kind==='offer'&&(!Number.isSafeInteger(command.amount)||command.amount<=0)) return Promise.reject(new Error('BROKERAGE_INVALID_OFFER'));
  if(pending&&key(pending)!==key(command)) return Promise.reject(new Error('BROKERAGE_PENDING_ACTION'));
  if(flight) return flight;
  pending ??= {...command,requestId:options.makeRequestId()};
  if(!/^[A-Za-z0-9_-]{8,128}$/.test(pending.requestId)) {pending=null;return Promise.reject(new Error('BROKERAGE_INVALID_REQUEST_ID'));}
  const request=pending;
  flight=Promise.resolve().then(()=>{
   if(disposed) throw new Error('BROKERAGE_CLIENT_CLOSED');
   if(!options.online()) throw new Error('BROKERAGE_OFFLINE');
   return options.send(request);
  }).then(result=>{pending=null;return result;}).finally(()=>{flight=null;});
  return flight;
 }
 return {
  run,
  pending:()=>pending?{...pending}:null,
  retry:()=>pending?run(pending):Promise.reject(new Error('BROKERAGE_NO_PENDING_ACTION')),
  // Call only after server reconciliation; never assume an uncertain request failed.
  acknowledgeReconciled:()=>{if(flight)throw new Error('BROKERAGE_REQUEST_IN_FLIGHT');pending=null;},
  dispose:()=>{disposed=true;pending=null;},
 };
}
