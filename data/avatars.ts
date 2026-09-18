import type { AvatarStyle } from '@/types/player';

export type AvatarOption = { id: AvatarStyle; label: string; requirement: string; gender: 'male' | 'female' | 'special'; skin: string; hair: string; shirt: string; accent: string };

export const avatarOptions: AvatarOption[] = [
  { id: 'driver', label: 'Sürücü', requirement: 'Başlangıç avatarı', gender: 'male', skin: '#D9A06F', hair: '#2B211E', shirt: '#173F57', accent: '#FFD21C' },
  { id: 'racer', label: 'Yarışçı', requirement: 'Seviye 5', gender: 'male', skin: '#B97850', hair: '#161616', shirt: '#B72B32', accent: '#F4F4F4' },
  { id: 'mechanic', label: 'Usta', requirement: 'Seviye 10', gender: 'male', skin: '#8E583B', hair: '#171717', shirt: '#285C48', accent: '#E9B949' },
  { id: 'navigator', label: 'Gezgin', requirement: 'Seviye 15', gender: 'male', skin: '#EDC09A', hair: '#B36A2E', shirt: '#365E7D', accent: '#8CD9FF' },
  { id: 'dealer', label: 'Galerici', requirement: 'Galeri kur', gender: 'male', skin: '#E2B184', hair: '#5B3828', shirt: '#232323', accent: '#FFD21C' },
  { id: 'collector', label: 'Koleksiyoncu', requirement: 'Özel araç sahibi ol', gender: 'male', skin: '#C98761', hair: '#6D4027', shirt: '#49346B', accent: '#D4B5FF' },
  { id: 'driver_female', label: 'Sürücü', requirement: 'Başlangıç avatarı', gender: 'female', skin: '#D9A06F', hair: '#2B211E', shirt: '#173F57', accent: '#FFD21C' },
  { id: 'racer_female', label: 'Yarışçı', requirement: 'Seviye 5', gender: 'female', skin: '#B97850', hair: '#161616', shirt: '#B72B32', accent: '#F4F4F4' },
  { id: 'mechanic_female', label: 'Usta', requirement: 'Seviye 10', gender: 'female', skin: '#8E583B', hair: '#171717', shirt: '#285C48', accent: '#E9B949' },
  { id: 'navigator_female', label: 'Gezgin', requirement: 'Seviye 15', gender: 'female', skin: '#EDC09A', hair: '#B36A2E', shirt: '#365E7D', accent: '#8CD9FF' },
  { id: 'dealer_female', label: 'Galerici', requirement: 'Galeri kur', gender: 'female', skin: '#E2B184', hair: '#5B3828', shirt: '#232323', accent: '#FFD21C' },
  { id: 'collector_female', label: 'Koleksiyoncu', requirement: 'Özel araç sahibi ol', gender: 'female', skin: '#C98761', hair: '#6D4027', shirt: '#49346B', accent: '#D4B5FF' },
  { id: 'admin', label: 'Yönetici', requirement: 'Sistem Yöneticisi', gender: 'special', skin: '#F4D2BA', hair: '#1A1A1A', shirt: '#0F172A', accent: '#EF4444' },
];


export function avatarOption(style?: string) {
  return avatarOptions.find((option) => option.id === style) ?? avatarOptions[0];
}
