export function creditedPurchaseMessage(formattedCoins: string, bonusPromotionCount: number, cleanupPending = false) {
  const credit = `${formattedCoins} oyun parası hesabınıza eklendi.${bonusPromotionCount ? ` Ayrıca ${bonusPromotionCount} öne çıkarma hakkı kazandınız.` : ''}`;
  return cleanupPending ? `${credit} Mağaza işlem kaydı temizlenemedi; uygulama bunu daha sonra güvenle yeniden deneyecek. Tekrar satın almayın.` : credit;
}

export function googleFinalizationPendingMessage(formattedCoins: string) {
  return `${formattedCoins} oyun parası hesabınıza eklendi. Google Play sonlandırması bekliyor; uygulama daha sonra güvenle yeniden deneyecek. Tekrar satın almayın.`;
}
