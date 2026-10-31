import { afterEach, describe, expect, it, vi } from 'vitest';
import { brokerageThinkingMs, revealBrokerageSpeech } from './brokerageSpeech';
afterEach(()=>vi.useRealTimers());
describe('brokerage speech presentation',()=>{
 it('keeps normal and offer thinking within the requested ranges',()=>{
  for(let revision=0;revision<30;revision++){
   expect(brokerageThinkingMs(revision)).toBeGreaterThanOrEqual(1000);
   expect(brokerageThinkingMs(revision)).toBeLessThanOrEqual(2000);
   expect(brokerageThinkingMs(revision,true)).toBeGreaterThanOrEqual(2000);
   expect(brokerageThinkingMs(revision,true)).toBeLessThanOrEqual(3000);
  }
 });
 it('reveals letters and completes only once, including repeated taps',()=>{
  vi.useFakeTimers();const text=vi.fn(),done=vi.fn();
  const reveal=revealBrokerageSpeech('Şimdi konuşalım.',text,done);
  vi.advanceTimersByTime(28);expect(text).toHaveBeenLastCalledWith('Ş');
  reveal.finish();reveal.finish();vi.runAllTimers();
  expect(text).toHaveBeenLastCalledWith('Şimdi konuşalım.');expect(done).toHaveBeenCalledTimes(1);
 });
 it('cancels without completion or late sound on leaving',()=>{
  vi.useFakeTimers();const done=vi.fn();
  const reveal=revealBrokerageSpeech('Merhaba',vi.fn(),done);
  reveal.cancel();vi.runAllTimers();reveal.finish();expect(done).not.toHaveBeenCalled();
 });
 it('finishes naturally and preserves unicode',()=>{
  vi.useFakeTimers();const text=vi.fn(),done=vi.fn();
  revealBrokerageSpeech('İyi 👍',text,done);vi.runAllTimers();
  expect(text).toHaveBeenLastCalledWith('İyi 👍');expect(done).toHaveBeenCalledTimes(1);
 });
});
