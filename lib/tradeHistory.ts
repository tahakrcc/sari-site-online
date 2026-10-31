type TradeCashRecord = {
  tradeCashAmount?: number;
  tradeCashPayerId?: string;
  tradeFee?: number;
};

export function tradeCashFlow(record: TradeCashRecord, playerId: string): 'paid' | 'received' | 'none' {
  if (!record.tradeCashAmount || record.tradeCashAmount <= 0) return 'none';
  if (record.tradeCashPayerId) return record.tradeCashPayerId === playerId ? 'paid' : 'received';
  // Eski takas kayıtlarında yalnızca teklif verenin aldığı araç kaydında
  // işlem bedeli vardır. Bu dal eski kayıtlar için geriye dönük uyumluluktur.
  return record.tradeFee !== undefined ? 'paid' : 'received';
}
