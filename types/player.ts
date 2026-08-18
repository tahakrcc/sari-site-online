export type PlayerAchievement = {
  id: string;
  title: string;
  description: string;
  unlockedAt?: string;
};

export type ProfileFrame = 'standard' | 'silver' | 'gold' | 'platinum' | 'legend';
export type { AvatarStyle } from '@/lib/avatarProgression';
import type { AvatarStyle } from '@/lib/avatarProgression';

export type PlayerXpReason = 'purchase' | 'sale' | 'first_sale' | 'inspection' | 'auction_win' | 'sales_milestone' | 'achievement';

export type PlayerXpEvent = {
  id: string;
  reason: PlayerXpReason;
  label: string;
  amount: number;
  createdAt: string;
};

export type PlayerReputation = {
  rating: number;
  reviewCount: number;
};

export type PlayerStats = {
  purchaseCount: number;
  saleCount: number;
  successfulSaleCount: number;
  totalTradeVolume: number;
  totalProfit: number;
};

export type Player = {
  id: string;
  role: 'player' | 'admin';
  displayName: string;
  username: string;
  avatarInitials: string;
  avatarStyle: AvatarStyle;
  unlockedAvatarStyles: AvatarStyle[];
  city: string;
  balance: number;
  level: number;
  xp: number;
  nextLevelXp: number;
  levelTitle: string;
  reputation: PlayerReputation;
  stats: PlayerStats;
  followerCount: number;
  followingPlayerIds: string[];
  achievements: PlayerAchievement[];
  profileFrame: ProfileFrame;
  unlockedProfileFrames: ProfileFrame[];
  xpEvents: PlayerXpEvent[];
  gallery?: PlayerGallery;
  garageContestAwards: GarageContestAward[];
  ownedVehicleIds: string[];
  showcaseVehicleIds: string[];
  locale?: 'tr' | 'en';
  tutorialVersion?: number;
  tutorialCompletedSteps?: string[];
};

export type PublicPlayerProfile = {
  id: string;
  displayName: string;
  username: string;
  avatarInitials: string;
  avatarStyle: AvatarStyle;
  city: string;
  level: number;
  levelTitle: string;
  rating: number;
  reviewCount: number;
  saleCount: number;
  successfulSaleCount: number;
  followerCount: number;
  profileFrame: ProfileFrame;
  showcaseVehicleIds: string[];
  gallery?: PlayerGallery;
};
import type { PlayerGallery } from './gallery';
import type { GarageContestAward } from './garageContest';
