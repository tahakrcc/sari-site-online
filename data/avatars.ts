import type { AvatarStyle } from '@/types/player';

export const avatarOptions: { id: AvatarStyle; label: string; requirement: string; skin: string; hair: string; shirt: string; accent: string }[] = [
  { id: 'driver', label: 'Sürücü', requirement: 'Başlangıç avatarı', skin: '#D9A06F', hair: '#2B211E', shirt: '#173F57', accent: '#FFD21C' },
  { id: 'racer', label: 'Yarışçı', requirement: 'Seviye 5', skin: '#B97850', hair: '#161616', shirt: '#B72B32', accent: '#F4F4F4' },
  { id: 'mechanic', label: 'Usta', requirement: 'Seviye 10', skin: '#8E583B', hair: '#171717', shirt: '#285C48', accent: '#E9B949' },
  { id: 'navigator', label: 'Gezgin', requirement: 'Seviye 15', skin: '#EDC09A', hair: '#B36A2E', shirt: '#365E7D', accent: '#8CD9FF' },
  { id: 'dealer', label: 'Galerici', requirement: 'Galeri kur', skin: '#E2B184', hair: '#5B3828', shirt: '#232323', accent: '#FFD21C' },
  { id: 'collector', label: 'Koleksiyoncu', requirement: 'Özel araç sahibi ol', skin: '#C98761', hair: '#6D4027', shirt: '#49346B', accent: '#D4B5FF' },
  { id: 'admin', label: 'Yönetici', requirement: 'Sistem Yöneticisi', skin: '#F4D2BA', hair: '#1A1A1A', shirt: '#0F172A', accent: '#EF4444' },
];

export const defaultAvatarStyle: AvatarStyle = 'driver';

export function avatarOption(style?: string) {
  return avatarOptions.find((option) => option.id === style) ?? avatarOptions[0];
}
