export const brokerageScenes = {
 murat: {background:require('@/assets/images/brokerage/backgrounds/bg01-sanayi-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/murat/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/murat/pleased-v2.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/murat/skeptical-v2.webp'),
  'angry':require('@/assets/images/brokerage/characters/murat/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/murat/deal-ready-v1.webp'),
 }},
 emre: {background:require('@/assets/images/brokerage/backgrounds/bg06-otopark-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/emre/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/emre/pleased-v1.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/emre/skeptical-v1.webp'),
  'angry':require('@/assets/images/brokerage/characters/emre/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/emre/deal-ready-v1.webp'),
 }},
 kemal: {background:require('@/assets/images/brokerage/backgrounds/bg02-apartman-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/kemal/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/kemal/pleased-v1.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/kemal/skeptical-v1.webp'),
  'angry':require('@/assets/images/brokerage/characters/kemal/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/kemal/deal-ready-v1.webp'),
 }},
 selim: {background:require('@/assets/images/brokerage/backgrounds/bg05-kucuk-galeri-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/selim/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/selim/pleased-v1.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/selim/skeptical-v1.webp'),
  'angry':require('@/assets/images/brokerage/characters/selim/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/selim/deal-ready-v1.webp'),
 }},
 hasan: {background:require('@/assets/images/brokerage/backgrounds/bg03-ciftlik-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/hasan/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/hasan/pleased-v1.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/hasan/skeptical-v1.webp'),
  'angry':require('@/assets/images/brokerage/characters/hasan/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/hasan/deal-ready-v1.webp'),
 }},
 orhan: {background:require('@/assets/images/brokerage/backgrounds/bg04-oto-pazari-v1.webp'),expressions:{
  'neutral':require('@/assets/images/brokerage/characters/orhan/neutral-v1.webp'),
  'pleased':require('@/assets/images/brokerage/characters/orhan/pleased-v1.webp'),
  'skeptical':require('@/assets/images/brokerage/characters/orhan/skeptical-v1.webp'),
  'angry':require('@/assets/images/brokerage/characters/orhan/angry-v1.webp'),
  'deal-ready':require('@/assets/images/brokerage/characters/orhan/deal-ready-v1.webp'),
 }},
} as const;
export const brokerageFallback = require('@/assets/images/brokerage/backgrounds/fallback-v1.webp');
// Only validated full-scene expressions belong here; cutouts are not interchangeable.
export const brokerageFullSceneExpressions: Record<keyof typeof brokerageScenes, {angry: number} & Partial<Record<keyof typeof brokerageScenes.murat.expressions, number>>> = {
 murat: {angry: require('@/assets/images/brokerage/scenes/workshop-owner-angry-v1.webp')},
 emre: {angry: require('@/assets/images/brokerage/scenes/apartment-owner-b-angry-v1.webp')},
 kemal: {angry: require('@/assets/images/brokerage/scenes/apartment-owner-angry-v1.webp')},
 selim: {angry: require('@/assets/images/brokerage/scenes/small-dealer-angry-v1.webp')},
 hasan: {angry: require('@/assets/images/brokerage/scenes/farm-owner-angry-v1.webp')},
 orhan: {angry: require('@/assets/images/brokerage/scenes/market-owner-angry-v1.webp')},
};
// Full photographic scenes, not cropped character overlays.
export const brokerageFullScenes = {
 murat: require('@/assets/images/brokerage/scenes/workshop-owner-v2.webp'),
 emre: require('@/assets/images/brokerage/scenes/apartment-owner-b-v1.webp'),
 kemal: require('@/assets/images/brokerage/scenes/apartment-owner-v1.webp'),
 selim: require('@/assets/images/brokerage/scenes/small-dealer-v1.webp'),
 hasan: require('@/assets/images/brokerage/scenes/farm-owner-v1.webp'),
 orhan: require('@/assets/images/brokerage/scenes/market-owner-v1.webp'),
} as const;
