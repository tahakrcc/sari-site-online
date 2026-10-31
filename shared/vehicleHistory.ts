export type PermanentVehicleHistory = {
 worstDamageClass: 'none'|'light'|'medium'|'heavy'|'total_loss';
 hasTotalLossHistory:boolean;
};
export function damageRecordText(amount:number,known:boolean|undefined,format:(value:number)=>string):string {
 return known===false?'Bilinmiyor':amount>0?format(amount):'Kayıt yok';
}
export function permanentHistoryText(history:PermanentVehicleHistory|undefined):string {
 if(!history)return 'Kalıcı geçmiş bilgisi yok';
 const labels={none:'Hasarsız',light:'Hafif hasar',medium:'Orta hasar',heavy:'Ağır hasar',total_loss:'Pert'};
 return `${history.hasTotalLossHistory?'Pert geçmişi var':'Pert geçmişi yok'} · geçmişteki en ağır durum: ${labels[history.worstDamageClass]}. Onarım geçmişi silmez.`;
}
