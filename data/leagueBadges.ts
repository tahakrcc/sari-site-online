import type { WeeklyLeague } from '@/shared/weeklyLeaderboard';

// Haftalık lig rozetleri: her tier için metalik kalkan amblemi (gerçek vektör görsel).
// SvgXml ile çizilir (bkz. data/avatarArt kalıbı). Renkler tier'a göre değişir; merkez
// motifi bronz/gümüş/altın için yıldız, platin için pırlanta, efsane için taçtır.

type Palette = {
  light: string;
  mid: string;
  dark: string;
  edge: string;
  motif: string;
  motifStroke: string;
};

const PALETTES: Record<WeeklyLeague, Palette> = {
  bronze: { light: '#F0C79B', mid: '#C0813F', dark: '#7A4E20', edge: '#5C3A18', motif: '#FBEAD3', motifStroke: '#7A4E20' },
  silver: { light: '#FBFDFE', mid: '#AEB9C1', dark: '#79858D', edge: '#5C666E', motif: '#FFFFFF', motifStroke: '#79858D' },
  gold: { light: '#FCEBA4', mid: '#E0B428', dark: '#A97E08', edge: '#8A6B00', motif: '#FFF7D6', motifStroke: '#A97E08' },
  platinum: { light: '#EAF8FB', mid: '#8FC6D6', dark: '#4F93A8', edge: '#3E7E93', motif: '#FBFFFF', motifStroke: '#4F93A8' },
  legend: { light: '#EAC9FF', mid: '#A45FD6', dark: '#6E2FAE', edge: '#5E2A93', motif: '#FCEFA0', motifStroke: '#7A5A00' },
};

function starMotif(p: Palette): string {
  return `<path d="M32 20 L35.5 30.1 L46.3 30.4 L37.7 36.9 L40.8 47.1 L32 41 L23.2 47.1 L26.3 36.9 L17.7 30.4 L28.5 30.1 Z" fill="${p.motif}" stroke="${p.motifStroke}" stroke-width="1.2" stroke-linejoin="round"/>`;
}

function gemMotif(p: Palette): string {
  return `<path d="M22 24 H42 L48 33 L32 52 L16 33 Z" fill="${p.motif}" stroke="${p.motifStroke}" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<path d="M16 33 H48 M22 24 L27 33 M42 24 L37 33 M27 33 L32 24 M37 33 L32 24 M27 33 L32 52 M37 33 L32 52" stroke="${p.motifStroke}" stroke-width="0.9" opacity="0.6" fill="none"/>`;
}

function crownMotif(p: Palette): string {
  return `<path d="M15 45 L19 27 L26 35 L32 23 L38 35 L45 27 L49 45 Z" fill="${p.motif}" stroke="${p.motifStroke}" stroke-width="1.2" stroke-linejoin="round"/>` +
    `<rect x="15" y="45.5" width="34" height="6" rx="1.5" fill="${p.motif}" stroke="${p.motifStroke}" stroke-width="1.2"/>` +
    `<circle cx="19" cy="26" r="2" fill="#E0453B"/><circle cx="32" cy="22" r="2.3" fill="#E0453B"/><circle cx="45" cy="26" r="2" fill="#E0453B"/>`;
}

const MOTIFS: Record<WeeklyLeague, (p: Palette) => string> = {
  bronze: starMotif,
  silver: starMotif,
  gold: starMotif,
  platinum: gemMotif,
  legend: crownMotif,
};

export function leagueBadgeXml(league: WeeklyLeague): string {
  const p = PALETTES[league];
  const ring = `ring-${league}`;
  const field = `field-${league}`;
  const gloss = `gloss-${league}`;
  return `<svg width="100%" height="100%" viewBox="0 0 64 72" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="${ring}" x1="12" y1="6" x2="52" y2="66" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${p.light}"/>
      <stop offset="0.5" stop-color="${p.mid}"/>
      <stop offset="1" stop-color="${p.dark}"/>
    </linearGradient>
    <linearGradient id="${field}" x1="32" y1="9" x2="32" y2="64" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="${p.dark}"/>
      <stop offset="1" stop-color="${p.edge}"/>
    </linearGradient>
    <linearGradient id="${gloss}" x1="32" y1="9" x2="32" y2="40" gradientUnits="userSpaceOnUse">
      <stop offset="0" stop-color="#FFFFFF" stop-opacity="0.35"/>
      <stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <path d="M32 3 L58 13 V37 C58 54 46 65 32 70 C18 65 6 54 6 37 V13 Z" fill="url(#${ring})" stroke="${p.edge}" stroke-width="2" stroke-linejoin="round"/>
  <path d="M32 9 L53 17 V37 C53 51 43 60 32 64 C21 60 11 51 11 37 V17 Z" fill="url(#${field})"/>
  <path d="M32 9 L53 17 V26 C53 21 43 17 32 17 C21 17 11 21 11 26 V17 Z" fill="url(#${gloss})"/>
  ${MOTIFS[league](p)}
</svg>`;
}
