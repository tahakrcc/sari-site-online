import { describe,it,expect,vi } from 'vitest';
import { createConversationDispatcher,parseBrokerageOffer,type ConversationCommand } from './brokerageConversationClient';
import type { Id } from '@/convex/_generated/dataModel';
const command:ConversationCommand={sessionId:'session-a' as Id<'brokerageSessions'>,expectedRevision:2,kind:'offer',amount:700000};
describe('brokerage conversation client',()=>{
 it.each(['','0','-1','1.5','1e3','NaN','Infinity','710.000','710,000','9007199254740992'])('rejects ambiguous/invalid amount %s',value=>expect(parseBrokerageOffer(value)).toBeNull());
 it('parses positive integer text',()=>expect(parseBrokerageOffer(' 710000 ')).toBe(710000));
 it('coalesces duplicate press and rejects a different in-flight action',async()=>{
  const send=vi.fn().mockResolvedValue('ok');
  const queue=createConversationDispatcher({send,online:()=>true,makeRequestId:()=> 'request_123'});
  const a=queue.run(command),b=queue.run(command);expect(a).toBe(b);
  await expect(queue.run({...command,amount:600000})).rejects.toThrow('PENDING_ACTION');
  expect(await a).toBe('ok');expect(send).toHaveBeenCalledTimes(1);expect(queue.pending()).toBeNull();
 });
 it('reuses failed request identity and preserves submitted amount',async()=>{
  const send=vi.fn().mockRejectedValueOnce(new Error('lost response')).mockResolvedValueOnce('ok');
  const makeRequestId=vi.fn(()=> 'request_123');
  const queue=createConversationDispatcher({send,online:()=>true,makeRequestId});
  await expect(queue.run(command)).rejects.toThrow('lost response');
  expect(queue.pending()).toMatchObject({amount:700000,requestId:'request_123'});
  await queue.retry();expect(send.mock.calls[1][0]).toEqual(send.mock.calls[0][0]);expect(makeRequestId).toHaveBeenCalledTimes(1);
 });
 it('does not send offline and blocks disposed account work',async()=>{
  let online=false;const send=vi.fn();const queue=createConversationDispatcher({send,online:()=>online,makeRequestId:()=> 'request_123'});
  await expect(queue.run(command)).rejects.toThrow('OFFLINE');online=true;
  const promise=queue.run(command);queue.dispose();await expect(promise).rejects.toThrow('CLOSED');expect(send).not.toHaveBeenCalled();
 });
 it('requires reconciliation before abandoning an uncertain action',async()=>{
  const send=vi.fn().mockRejectedValueOnce(Error('network')).mockResolvedValueOnce('ok');
  const queue=createConversationDispatcher({send,online:()=>true,makeRequestId:()=> 'request_123'});
  await expect(queue.run(command)).rejects.toThrow('network');queue.acknowledgeReconciled();
  await expect(queue.run({...command,expectedRevision:3,amount:710000})).resolves.toBe('ok');
 });
});
