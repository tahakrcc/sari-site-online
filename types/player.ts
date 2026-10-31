export type PlayerAchievement = {
  id: string;
  title: string;
  description: string;
  unlockedAt?: string;
};

export type ProfileFrame = 'standard' | 'silver' | 'gold' | 'platinum' | 'gallery-signature' | 'legend' | 'master' | 'elite' | 'album-collector' | 'album-collector-v2' | 'album-collector-v3' | 'bp-season-one' | 'admin';
export type { AvatarStyle } from '@/lib/avatarProgression';
import type { AvatarStyle } from '@/lib/avatarProgression';

export type PlayerXpReason = 'purchase' | 'sale' | 'first_sale' | 'inspection' | 'sales_milestone' | 'achievement';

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
  role: 'player' | 'admin' | 'owner';
  displayName: string;
  username: string;
  avatarInitials: string;
  avatarStyle: AvatarStyle;
  unlockedAvatarStyles: AvatarStyle[];
  city: string;
  balance: number;
  blockedBalance?: number;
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
  equippedBadgeId?: string;
  temporaryBadgeId?: string;
  temporaryBadgeExpiresAt?: number;
  xpEvents: PlayerXpEvent[];
  gallery?: PlayerGallery;
  garageContestAwards: GarageContestAward[];
  ownedVehicleCount: number;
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
