type HealthSnapshot = {
  incidents: { open: { count: number } };
  storeFinalization: { failed: { count: number } };
};

type ReplenishmentSnapshot = { errors: number };

export function getSystemHealth(
  health: HealthSnapshot | undefined,
  replenish: ReplenishmentSnapshot | null | undefined,
): 'healthy' | 'warning' | 'unknown' {
  if (health === undefined || replenish == null) return 'unknown';
  return health.incidents.open.count === 0 &&
    health.storeFinalization.failed.count === 0 &&
    replenish.errors === 0
    ? 'healthy'
    : 'warning';
}
