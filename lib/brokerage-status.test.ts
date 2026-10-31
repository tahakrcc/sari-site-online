import { describe, expect, it } from 'vitest';
import { brokerageStatus, brokerageTime } from './brokerage-status';
describe('brokerage shortcut status',()=>{
 it('formats server remaining time',()=>{expect(brokerageTime(42)).toBe('00:42');expect(brokerageTime(504)).toBe('08:24');expect(brokerageTime(null)).toBe('—');expect(brokerageTime(-1)).toBe('00:00');});
 it('waits for authoritative result at deadline',()=>{expect(brokerageStatus('searching',0)).toBe('Sonuç bekleniyor');});
 it('shows found and negotiating states',()=>{expect(brokerageStatus('found',50)).toBe('Araç bulundu');expect(brokerageStatus('negotiating',504)).toBe('Görüşme · 08:24');});
 it('does not show stale countdown offline',()=>{expect(brokerageStatus('searching',42,true)).toBe('Bağlantı bekleniyor');});
 it('clears terminal state',()=>{expect(brokerageStatus(undefined,null)).toBeNull();expect(brokerageStatus('purchased',null)).toBeNull();expect(brokerageStatus('found',0)).toBe('Süre doldu');});
});
