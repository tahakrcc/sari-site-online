import {it,expect} from 'vitest';
import {damageRecordText,permanentHistoryText} from './vehicleHistory';
it('unknown record never becomes clean or zero money',()=>{expect(damageRecordText(0,false,String)).toBe('Bilinmiyor');expect(damageRecordText(5000,false,String)).toBe('Bilinmiyor');});
it('legacy known records retain labels',()=>{expect(damageRecordText(0,undefined,String)).toBe('Kayıt yok');expect(damageRecordText(5000,true,String)).toBe('5000');});
it('permanent total loss is distinct from repair status',()=>{expect(permanentHistoryText({hasTotalLossHistory:true,worstDamageClass:'total_loss'})).toContain('Pert geçmişi var');expect(permanentHistoryText(undefined)).toBe('Kalıcı geçmiş bilgisi yok');});
