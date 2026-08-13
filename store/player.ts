import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { levelFromXp, levelTitleFor, nextLevelXpFor, unlockedFramesForLevel, xpRewards } from '@/data/levels';
import { Player, PlayerXpEvent, PlayerXpReason } from '@/types/player';
import { PlayerGallery } from '@/types/gallery';

export const demoPlayer: Player = {
  id: 'player-tk-001',
  role: 'admin',
  displayName: 'TK Motors',
  username: 'tkmotors',
  avatarInitials: 'TK',
  city: 'İstanbul',
  balance: 4_850_000,
  level: 8,
  xp: 1_840,
  nextLevelXp: 2_500,
  levelTitle: 'Usta Adayı',
  reputation: { rating: 4.8, reviewCount: 17 },
  stats: {
    purchaseCount: 24,
    saleCount: 18,
    successfulSaleCount: 17,
    totalTradeVolume: 38_750_000,
    totalProfit: 4_270_000,
  },
  followerCount: 326,
  followingPlayerIds: ['player-mert-004', 'player-keskin-011'],
  achievements: [
    { id: 'first-purchase', title: 'İlk Anahtar', description: 'İlk aracını satın aldın.', unlockedAt: '2026-07-18' },
    { id: 'ten-sales', title: 'Piyasa Isındı', description: '10 başarılı satış yaptın.', unlockedAt: '2026-08-02' },
    { id: 'trusted-seller', title: 'Güvenilir Satıcı', description: '4.5 üzeri itibar puanına ulaştın.', unlockedAt: '2026-08-08' },
  ],
  profileFrame: 'silver',
  unlockedProfileFrames: ['standard', 'silver'],
  xpEvents: [],
  garageContestAwards: [],
  ownedVehicleIds: ['SSO-R77D-1089', 'SSO-TK1A-0042', 'SSO-TK2V-0188'],
  showcaseVehicleIds: ['SSO-R77D-1089', 'SSO-TK1A-0042'],
};

type PlayerStore = {
  player: Player;
  updateProfile: (values: Pick<Player, 'displayName' | 'username' | 'city'>) => void;
  toggleShowcaseVehicle: (vehicleId: string) => boolean;
  toggleFollowPlayer: (playerId: string) => boolean;
  selectProfileFrame: (frame: Player['profileFrame']) => boolean;
  spendBalance: (amount: number) => boolean;
  awardXp: (reason: PlayerXpReason, label: string, customAmount?: number) => void;
  receiveTradeReview: (rating: number) => void;
  createGallery: (name: string, description: string, theme: PlayerGallery['theme']) => PlayerGallery;
  updateGallery: (name: string, description: string, theme: PlayerGallery['theme']) => void;
  awardGarageContestPrestige: (weekKey: string, rank: number) => void;
  completeVehiclePurchase: (vehicleId: string, price: number) => boolean;
  completeVehicleSale: (vehicleId: string, price: number, profit: number) => boolean;
  resetDemoPlayer: () => void;
};

export const usePlayerStore = create<PlayerStore>()(
  persist(
    (set, get) => ({
      player: demoPlayer,
      updateProfile: (values) => {
        const initials = values.displayName
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((part) => part[0]?.toLocaleUpperCase('tr-TR'))
          .join('');

        set((state) => ({
          player: { ...state.player, ...values, avatarInitials: initials || state.player.avatarInitials },
        }));
      },
      toggleShowcaseVehicle: (vehicleId) => {
        const player = get().player;
        if (!player.ownedVehicleIds.includes(vehicleId)) return false;

        const isSelected = player.showcaseVehicleIds.includes(vehicleId);
        const showcaseLimit = player.gallery?.benefits?.showcaseSlots ?? 3;
        if (!isSelected && player.showcaseVehicleIds.length >= showcaseLimit) return false;

        set({
          player: {
            ...player,
            showcaseVehicleIds: isSelected
              ? player.showcaseVehicleIds.filter((id) => id !== vehicleId)
              : [...player.showcaseVehicleIds, vehicleId],
          },
        });
        return true;
      },
      toggleFollowPlayer: (playerId) => {
        const player = get().player;
        if (!playerId || playerId === player.id) return false;
        const following = player.followingPlayerIds.includes(playerId);
        set({ player: { ...player, followingPlayerIds: following ? player.followingPlayerIds.filter((id) => id !== playerId) : [...player.followingPlayerIds, playerId] } });
        return !following;
      },
      selectProfileFrame: (frame) => {
        const player = get().player;
        if (!player.unlockedProfileFrames.includes(frame)) return false;
        set({ player: { ...player, profileFrame: frame } });
        return true;
      },
      spendBalance: (amount) => {
        const player = get().player;
        if (amount <= 0 || player.balance < amount) return false;
        set({ player: { ...player, balance: player.balance - amount } });
        return true;
      },
      awardXp: (reason, label, customAmount) => set((state) => ({ player: applyXpAwards(state.player, [{ reason, label, amount: customAmount ?? xpRewards[reason] }]) })),
      receiveTradeReview: (rating) => set((state) => {
        const safeRating = Math.min(5, Math.max(1, rating));
        const reviewCount = state.player.reputation.reviewCount + 1;
        const average = ((state.player.reputation.rating * state.player.reputation.reviewCount) + safeRating) / reviewCount;
        return { player: { ...state.player, reputation: { rating: Math.round(average * 10) / 10, reviewCount } } };
      }),
      createGallery: (name, description, theme) => {
        const player = get().player;
        if (player.level < 8) throw new Error('Galeri kurmak için Seviye 8 olmalısınız.');
        if (player.gallery) return player.gallery;
        const cleanName = name.trim();
        if (cleanName.length < 3 || cleanName.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
        const gallery: PlayerGallery = { id: `gallery-${player.id}`, ownerId: player.id, name: cleanName, slug: slugify(cleanName), description: description.trim().slice(0, 120), foundedAt: new Date().toISOString(), theme };
        set({ player: { ...player, gallery } });
        return gallery;
      },
      updateGallery: (name, description, theme) => {
        const player = get().player;
        if (!player.gallery) throw new Error('Önce galeri kurmalısınız.');
        const cleanName = name.trim();
        if (cleanName.length < 3 || cleanName.length > 30) throw new Error('Galeri adı 3–30 karakter olmalıdır.');
        set({ player: { ...player, gallery: { ...player.gallery, name: cleanName, slug: slugify(cleanName), description: description.trim().slice(0, 120), theme } } });
      },
      awardGarageContestPrestige: (weekKey, rank) => set((state) => {
        if ((state.player.garageContestAwards ?? []).some((award) => award.weekKey === weekKey)) return state;
        const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
        return { player: { ...state.player, garageContestAwards: [{ weekKey, rank, title: rank === 1 ? 'Haftanın Garajı' : 'Garaj Finalisti', expiresAt }, ...(state.player.garageContestAwards ?? [])] } };
      }),
      completeVehiclePurchase: (vehicleId, price) => {
        const player = get().player;
        if (price <= 0 || player.balance < price || player.ownedVehicleIds.includes(vehicleId)) return false;
        set({
          player: applyXpAwards({
            ...player,
            balance: player.balance - price,
            ownedVehicleIds: [...player.ownedVehicleIds, vehicleId],
            stats: {
              ...player.stats,
              purchaseCount: player.stats.purchaseCount + 1,
              totalTradeVolume: player.stats.totalTradeVolume + price,
            },
          }, [{ reason: 'purchase', label: 'Başarılı araç satın alma', amount: xpRewards.purchase }]),
        });
        return true;
      },
      completeVehicleSale: (vehicleId, price, profit) => {
        const player = get().player;
        if (price <= 0 || !player.ownedVehicleIds.includes(vehicleId)) return false;
        const nextSaleCount = player.stats.saleCount + 1;
        const awards: { reason: PlayerXpReason; label: string; amount: number }[] = [
          { reason: 'sale', label: 'Başarılı araç satışı', amount: xpRewards.sale },
        ];
        if (player.stats.saleCount === 0) awards.push({ reason: 'first_sale', label: 'İlk satış bonusu', amount: xpRewards.first_sale });
        if (nextSaleCount % 10 === 0) awards.push({ reason: 'sales_milestone', label: `${nextSaleCount} satış kilometre taşı`, amount: xpRewards.sales_milestone });
        set({
          player: applyXpAwards({
            ...player,
            balance: player.balance + price,
            ownedVehicleIds: player.ownedVehicleIds.filter((id) => id !== vehicleId),
            showcaseVehicleIds: player.showcaseVehicleIds.filter((id) => id !== vehicleId),
            stats: {
              ...player.stats,
              saleCount: nextSaleCount,
              successfulSaleCount: player.stats.successfulSaleCount + 1,
              totalTradeVolume: player.stats.totalTradeVolume + price,
              totalProfit: player.stats.totalProfit + profit,
            },
          }, awards),
        });
        return true;
      },
      resetDemoPlayer: () => set({ player: demoPlayer }),
    }),
    {
      name: 'sari-site-player',
      storage: createJSONStorage(() => AsyncStorage),
      partialize: (state) => ({ player: state.player }),
      version: 6,
      migrate: (persistedState, version) => {
        const state = persistedState as { player?: Player };
        if (!state.player) return persistedState as PlayerStore;

        const legacyVehicleMap: Record<string, string> = {
          'auron-a5': 'SSO-TK1A-0042',
          'nord-xr': 'SSO-R77D-1089',
          'rivon-r3': 'SSO-TK2V-0188',
        };
        const migrateIds = (ids: string[]) => ids.map((id) => legacyVehicleMap[id] ?? id);

        const migratedVehicleIds = version < 2 ? migrateIds(state.player.ownedVehicleIds) : state.player.ownedVehicleIds;
        const migratedShowcaseIds = version < 2 ? migrateIds(state.player.showcaseVehicleIds) : state.player.showcaseVehicleIds;

        const level = levelFromXp(state.player.xp);
        return {
          ...state,
          player: {
            ...state.player,
            role: state.player.role ?? 'admin',
            level,
            levelTitle: levelTitleFor(level),
            nextLevelXp: nextLevelXpFor(level),
            unlockedProfileFrames: state.player.unlockedProfileFrames ?? unlockedFramesForLevel(level),
            xpEvents: state.player.xpEvents ?? [],
            garageContestAwards: state.player.garageContestAwards ?? [],
            ownedVehicleIds: migratedVehicleIds,
            showcaseVehicleIds: migratedShowcaseIds,
          },
        } as PlayerStore;
      },
    },
  ),
);

function applyXpAwards(player: Player, awards: { reason: PlayerXpReason; label: string; amount: number }[]) {
  const validAwards = awards.filter((award) => award.amount > 0);
  const xp = player.xp + validAwards.reduce((total, award) => total + award.amount, 0);
  const level = levelFromXp(xp);
  const unlockedProfileFrames = unlockedFramesForLevel(level);
  const newEvents: PlayerXpEvent[] = validAwards.map((award, index) => ({
    id: `xp-${Date.now().toString(36)}-${index}-${Math.random().toString(36).slice(2, 7)}`,
    reason: award.reason,
    label: award.label,
    amount: award.amount,
    createdAt: new Date().toISOString(),
  }));
  const currentFrameStillUnlocked = unlockedProfileFrames.includes(player.profileFrame);

  return {
    ...player,
    xp,
    level,
    levelTitle: levelTitleFor(level),
    nextLevelXp: nextLevelXpFor(level),
    unlockedProfileFrames,
    profileFrame: currentFrameStillUnlocked ? player.profileFrame : unlockedProfileFrames.at(-1) ?? 'standard',
    xpEvents: [...newEvents, ...(player.xpEvents ?? [])].slice(0, 50),
  };
}

function slugify(value: string) {
  return value.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}
