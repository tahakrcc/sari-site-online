import { expect,it } from 'vitest';
import { campaignLocalTime,campaignTimestamp } from './brokerageCampaignTime';
it('converts explicit UTC+03 input independently of host timezone',()=>{
 expect(campaignTimestamp('2026-10-22T00:30')).toBe(Date.parse('2026-10-21T21:30:00Z'));
 expect(campaignLocalTime(Date.parse('2026-10-21T21:30:00Z'))).toBe('2026-10-22T00:30');
});
it('rejects normalized invalid dates and unsupported forms',()=>{
 for(const value of ['','2026-02-30T12:00','2026-10-22T25:00','2026-10-22','2026-10-22T12:00Z'])expect(campaignTimestamp(value)).toBeNull();
});
