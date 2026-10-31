import { useCallback, useEffect, useRef, useState } from 'react';
import { useConvex, useConvexAuth, useQuery } from 'convex/react';
import { randomUUID } from 'expo-crypto';
import { useNetworkStatusOptional } from '@/providers/NetworkStatusProvider';
import { brokerageNegotiationApi, type BrokerageNegotiationResult } from '@/shared/brokerageNegotiationApi';
import { brokeragePlayerApi } from '@/shared/brokeragePlayerApi';
import { createConversationDispatcher, type ConversationCommand, type ConversationRequest } from '@/lib/brokerageConversationClient';
import type { Id } from '@/convex/_generated/dataModel';

/** Screen attachment is Step 12; disabled by default, with no background mutations. */
export function useBrokerageConversation(playerId:string|null, sessionId:Id<'brokerageSessions'>|null, enabled=false) {
 const convex=useConvex(), auth=useConvexAuth();
 const {status}=useNetworkStatusOptional();
 const active=enabled&&auth.isAuthenticated&&Boolean(playerId)&&Boolean(sessionId);
 const history=useQuery(brokerageNegotiationApi.history,active?{sessionId:sessionId!}:'skip');
 const online=useRef(status!=='offline');online.current=status!=='offline';
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [pending,setPending]=useState<ConversationRequest|null>(null);
 const scope=useRef<object|null>(null);
 const flights=useRef(new Map<object,number>());
 const dispatcher=useRef<ReturnType<typeof createConversationDispatcher<BrokerageNegotiationResult>>|null>(null);
 useEffect(()=>{
  setBusy(false);setError(null);setPending(null);
  if(!active)return;
  const token={};scope.current=token;
  const queue=createConversationDispatcher<BrokerageNegotiationResult>({
   online:()=>online.current,makeRequestId:randomUUID,
   send:request=>{
    const base={sessionId:request.sessionId,expectedRevision:request.expectedRevision,requestId:request.requestId};
    if(request.kind==='begin')return convex.mutation(brokerageNegotiationApi.beginConversation,base);
    if(request.kind==='appeal')return convex.mutation(brokerageNegotiationApi.appealInspection,base);
    if(request.kind==='choice')return convex.mutation(brokerageNegotiationApi.selectChoice,{...base,choiceId:request.choiceId});
    return convex.mutation(brokerageNegotiationApi.offer,{...base,amount:request.amount});
   },
  });
  dispatcher.current=queue;
  return ()=>{queue.dispose();if(scope.current===token){scope.current=null;dispatcher.current=null;}};
 },[active,playerId,sessionId,convex]);
 const run=useCallback(async(command:ConversationCommand)=>{
  const token=scope.current,queue=dispatcher.current;
  if(!active||!token||!queue||command.sessionId!==sessionId)throw Error('BROKERAGE_NOT_READY');
  flights.current.set(token,(flights.current.get(token)??0)+1);
  setBusy(true);setError(null);
  try{return await queue.run(command);}
  catch(cause){if(scope.current===token)setError(cause instanceof Error?cause.message:'İşlem gönderilemedi.');throw cause;}
  finally{const remaining=(flights.current.get(token)??1)-1;if(remaining)flights.current.set(token,remaining);else flights.current.delete(token);if(scope.current===token){setBusy(remaining>0);setPending(queue.pending());}}
 },[active,sessionId]);
 const reconcile=useCallback(async()=>{
  const token=scope.current,queue=dispatcher.current;
  if(!active||!token||!queue||!online.current||busy||flights.current.has(token))throw Error('BROKERAGE_NOT_READY');
  setBusy(true);setError(null);
  try{
   const result=await convex.mutation(brokeragePlayerApi.resume,{});
   if(scope.current===token){queue.acknowledgeReconciled();setPending(null);}
   return result;
  }catch(cause){if(scope.current===token)setError(cause instanceof Error?cause.message:'Görüşme yenilenemedi.');throw cause;}
  finally{if(scope.current===token)setBusy(false);}
 },[active,busy,convex]);
 return {
  history:active?history:undefined,isLoading:active&&history===undefined,isOffline:status==='offline',busy,error,
  pendingRequest:active?pending:null,
  begin:(revision:number)=>run({kind:'begin',sessionId:sessionId!,expectedRevision:revision}),
  choose:(revision:number,choiceId:string)=>run({kind:'choice',sessionId:sessionId!,expectedRevision:revision,choiceId}),
  offer:(revision:number,amount:number)=>run({kind:'offer',sessionId:sessionId!,expectedRevision:revision,amount}),
  appeal:(revision:number)=>run({kind:'appeal',sessionId:sessionId!,expectedRevision:revision}),
  retryPending:()=>pending?run(pending):Promise.reject(Error('BROKERAGE_NO_PENDING_ACTION')),
  reconcile,
 };
}
