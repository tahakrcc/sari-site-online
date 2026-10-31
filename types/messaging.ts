export type MessageAudience = 'buyer' | 'seller' | 'any';

export type PresetMessageId =
  | 'hello' | 'still_available' | 'last_price' | 'negotiable' | 'inspection_request' | 'review_offer' | 'thanks' | 'not_interested'
  | 'seller_hello' | 'available_yes' | 'sold' | 'some_negotiation' | 'final_price' | 'inspection_allowed' | 'inspection_denied' | 'send_offer' | 'seller_thanks'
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
  listingGameId?: string;
  listingTitle?: string;
};

export type MessageThread = {
  id: string;
  participant1Id: string;
  participant2Id: string;
  otherId: string;
  otherName: string;
  createdAt: string;
  updatedAt: string;
  unreadCount?: number;
  messages: ChatMessage[];
  otherAvatar?: string;
  otherFrame?: string;
  otherBadge?: string;
  activeListingGameId?: string;
};
