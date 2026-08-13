export type MessageAudience = 'buyer' | 'seller';

export type PresetMessageId =
  | 'hello' | 'still_available' | 'last_price' | 'negotiable' | 'inspection_request' | 'review_offer' | 'thanks'
  | 'available_yes' | 'sold' | 'some_negotiation' | 'final_price' | 'inspection_allowed' | 'send_offer' | 'seller_thanks'
  | 'inspection_damage' | 'engine_worse' | 'discount_after_inspection';

export type PresetMessage = {
  id: PresetMessageId;
  text: string;
  audience: MessageAudience;
  requiresInspection?: boolean;
};

export type ChatMessage = {
  id: string;
  presetId: PresetMessageId;
  text: string;
  senderId: string;
  senderName: string;
  sentAt: string;
  readByIds: string[];
};

export type MessageThread = {
  id: string;
  listingId: string;
  listingKind?: 'vehicle' | 'classified';
  listingTitle?: string;
  classifiedSection?: string;
  vehicleId?: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  createdAt: string;
  updatedAt: string;
  unreadCount?: number;
  messages: ChatMessage[];
};
