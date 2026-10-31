import { PresetMessage } from '../types/messaging';

export const messagePresets: PresetMessage[] = [
  { id: 'hello', text: 'Merhaba.', audience: 'buyer' },
  { id: 'still_available', text: 'İlan hâlâ aktif mi?', audience: 'buyer' },
  { id: 'last_price', text: 'Son fiyat nedir?', audience: 'buyer' },
  { id: 'negotiable', text: 'Pazarlık payı var mı?', audience: 'buyer' },
  { id: 'inspection_request', text: 'Ekspertiz yaptırabilir miyim?', audience: 'buyer' },
  { id: 'review_offer', text: 'Teklifimi değerlendirebilir misiniz?', audience: 'buyer' },
  { id: 'thanks', text: 'Teşekkür ederim.', audience: 'buyer' },
  { id: 'not_interested', text: 'Bu araçla artık ilgilenmiyorum.', audience: 'buyer' },
  { id: 'seller_hello', text: 'Merhaba.', audience: 'seller' },
  { id: 'available_yes', text: 'Evet, ilan hâlâ aktif.', audience: 'seller' },
  { id: 'sold', text: 'İlan artık aktif değil.', audience: 'seller' },
  { id: 'some_negotiation', text: 'Biraz pazarlık olur.', audience: 'seller' },
  { id: 'final_price', text: 'Son fiyat budur.', audience: 'seller' },
  { id: 'inspection_allowed', text: 'Evet, bu araca ekspertiz yaptırabilirsiniz. İzin verdim.', audience: 'seller' },
  { id: 'inspection_denied', text: 'Hayır, bu araca ekspertiz yaptırmanıza izin vermiyorum.', audience: 'seller' },
  { id: 'send_offer', text: 'Teklifinizi gönderin.', audience: 'seller' },
  { id: 'seller_thanks', text: 'Teşekkür ederim.', audience: 'seller' },
  { id: 'inspection_damage', text: 'Ekspertizde hasar çıktı.', audience: 'buyer', requiresInspection: true },
  { id: 'engine_worse', text: 'Motor beklediğimden kötü çıktı.', audience: 'buyer', requiresInspection: true },
  { id: 'discount_after_inspection', text: 'Bu nedenle fiyatı düşürür müsünüz?', audience: 'buyer', requiresInspection: true },
];

export const presetsForAudience = (audience: 'buyer' | 'seller', hasInspection: boolean) => messagePresets.filter((preset) => preset.audience === audience && (!preset.requiresInspection || hasInspection));
