export function brokerageTime(seconds: number | null) {
  if (seconds === null) return '—';
  const value = Math.max(0, Math.ceil(seconds));
  return `${Math.floor(value / 60).toString().padStart(2, '0')}:${(value % 60).toString().padStart(2, '0')}`;
}

export function brokerageStatus(status: string | undefined, seconds: number | null, offline = false) {
  if (!status) return null;
  if (offline) return 'Bağlantı bekleniyor';
  if (seconds === 0) return status === 'searching' ? 'Sonuç bekleniyor' : 'Süre doldu';
  if (status === 'searching') return `Aranıyor · ${brokerageTime(seconds)}`;
  if (status === 'found') return 'Araç bulundu';
  if (status === 'negotiating' || status === 'agreed') return `Görüşme · ${brokerageTime(seconds)}`;
  return null;
}
