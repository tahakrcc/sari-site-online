export const notificationTypes = {
  auction_announcement:'Açık artırma duyurusu', auction_cancelled:'Açık artırma iptali', market_fee:'Pazar işlem ücreti', sold:'Satış tamamlandı', commission:'Komisyon geliri', accident:'Araç kazası', listing_fee:'İlan ücreti', gallery_upkeep:'Galeri giderleri',
  battle_pass_reward:'Battle Pass ödülü', announcement:'Duyurular', admin_message:'Yönetim mesajı', admin_balance:'Yönetim bakiye değişikliği', admin_xp:'Yönetim XP hediyesi', admin_resource:'Yönetim kaynak hediyesi', admin_vehicle_added:'Yönetim araç ekledi', admin_vehicle_removed:'Yönetim araç kaldırdı', listing_removed:'İlan kaldırıldı',
  store_purchase:'Mağaza alışverişi', store_refund:'Mağaza iadesi', iap_credit:'Satın alma bakiyesi', iap_refund:'Satın alma iadesi',
  message:'Yeni mesaj', offer:'Yeni teklif', offer_counter:'Karşı teklif geldi', offer_buyer_counter:'Alıcıdan yeni teklif', offer_buyer_ready:'Alıcı hazır', offer_cancelled:'Teklif iptali', offer_expired:'Teklif süresi doldu', offer_funds_required:'Teklif için bakiye gerekli',
  sale:'Araç satışı', trade_offer:'Takas teklifi', trade_counter:'Takas karşı teklifi', trade_counter_withdrawn:'Takas teklifi geri çekildi', trade_completed:'Takas tamamlandı',
  price_drop:'Fiyat düştü', favorite_sold:'Favori ilan kapandı', favorite_reminder:'Favori hatırlatması', gallery_update:'Galeri güncellemeleri', gallery_deal:'Galeri anlaşmaları', wanted_offer:'Aranan araca teklif',
  auction_outbid:'Açık artırmada geçildin', auction_refund:'Açık artırma iadesi', auction_reminder:'Açık artırma hatırlatması', auction_started:'Açık artırma başladı', auction_won:'Açık artırma kazanıldı',
  inspection_ready:'Ekspertiz hazır', inspection_cancelled:'Ekspertiz iptal edildi', brokerage_found:'Simsarlık: araç bulundu', system_buyer_offer:'Sistem alıcısı teklifi',
  daily_reward:'Günlük ödül', daily_wheel:'Şans çarkı', achievement:'Başarım', level_up:'Seviye atlama', weekly_mission:'Haftalık görev', weekly_leaderboard_reward:'Haftalık sıralama ödülü', gallery_contest_reward:'Galeri yarışması ödülü', app_feedback_reward:'Geri bildirim ödülü',
  daily_duel_bye:'Düello: tur atlama', daily_duel_matched:'Düello eşleşmesi', daily_duel_result:'Düello sonucu', activity_reminder:'Etkinlik hatırlatması', brand_market:'Marka borsası', brand_market_target:'Borsa hedefi', emergency_listing:'Acil ilan',
  listing_edit_approval:'İlan değişikliği onayı', listing_edit_rejected:'İlan değişikliği reddi', review_request:'Değerlendirme isteği', report_resolved:'Şikâyet sonucu', support_message:'Destek mesajı', security:'Hesap güvenliği', system:'Sistem ve duyurular', other:'Diğer bildirimler',
} as const;
export type NotificationChannel = 'push' | 'inApp';
export type NotificationPreferences = Record<string, {push:boolean;inApp:boolean}>;
export const mandatoryInAppTypes = new Set<string>([
  'security','support_message','store_purchase','store_refund','iap_credit','iap_refund',
  'sold','sale','trade_completed','listing_removed','report_resolved','inspection_ready',
  'inspection_cancelled','listing_edit_approval','listing_edit_rejected','admin_balance',
  'admin_vehicle_added','admin_vehicle_removed',
]);
export const notificationGroups = {
  conversations: { title: 'Mesajlar ve teklifler', description: 'Mesaj, teklif ve takas gelişmeleri.', types: [
    'message','offer','offer_counter','offer_buyer_counter','offer_buyer_ready','offer_cancelled','offer_expired','offer_funds_required',
    'trade_offer','trade_counter','trade_counter_withdrawn','wanted_offer','review_request',
  ] },
  market: { title: 'Pazar ve fırsatlar', description: 'İlan, fiyat ve açık artırma haberleri.', types: [
    'auction_announcement','auction_cancelled','market_fee','commission','accident','listing_fee',
    'gallery_upkeep','price_drop','favorite_sold','favorite_reminder','gallery_update','gallery_deal',
    'auction_outbid','auction_refund','auction_reminder','auction_started','auction_won',
    'brand_market','brand_market_target','emergency_listing','brokerage_found','system_buyer_offer',
  ] },
  rewards: { title: 'Ödüller ve duyurular', description: 'Kazanımlar, görevler ve oyun duyuruları.', types: [
    'battle_pass_reward','announcement','admin_message','admin_xp','admin_resource','daily_reward',
    'daily_wheel','achievement','level_up','weekly_mission','weekly_leaderboard_reward',
    'gallery_contest_reward','app_feedback_reward','daily_duel_bye','daily_duel_matched',
    'daily_duel_result','system','other',
  ] },
  reminders: { title: 'Etkinlik hatırlatmaları', description: 'Araç Bil, günlük düello ve garaj oylaması; günde en fazla bir kez.', types: ['activity_reminder'] },
} as const;
export type NotificationGroup = keyof typeof notificationGroups;
export function notificationGroupEnabled(preferences: NotificationPreferences|undefined, group: NotificationGroup) {
 return notificationGroups[group].types.every(type => notificationAllowed(preferences,type,'push') && notificationAllowed(preferences,type,'inApp'));
}
export function notificationAllowed(preferences:NotificationPreferences|undefined,type:string,channel:NotificationChannel){
 const key=Object.prototype.hasOwnProperty.call(notificationTypes,type)?type:'other';
 if(channel==='inApp' && mandatoryInAppTypes.has(key))return true;
 return preferences?.[key]?.[channel] ?? (key==='activity_reminder' ? false : true);
}
