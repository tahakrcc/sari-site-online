export type PlayerRole = 'player' | 'admin' | 'owner';

export function isAdminRole(role: PlayerRole | string): role is 'admin' | 'owner' {
  return role === 'admin' || role === 'owner';
}

export function roleLabel(role: PlayerRole | string) {
  if (role === 'owner') return 'OWNER';
  if (role === 'admin') return 'ADMIN';
  return 'OYUNCU';
}
