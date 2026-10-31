import { useMemo } from 'react';
import { useQueries, useQuery } from 'convex/react';
import { api } from '@/convex/_generated/api';
import type { Id } from '@/convex/_generated/dataModel';
import { MAX_SHOWCASE_VEHICLES } from '@/shared/showcase';
import { useVehicleModelUrls } from '@/hooks/useVehicleModel';
import { vehicleModelSlug } from '@/data/catalog';
import type { Vehicle } from '@/types/vehicle';

// Subscribe only to this block's public profiles, and resolve models near the camera.
export function useDistrictShowcase(ownerIds: string[], nearby: number, enabled: boolean) {
  const key = JSON.stringify(enabled ? ownerIds : []);
  const requests = useMemo(() => Object.fromEntries((JSON.parse(key) as string[]).map(id => [id, {
    query: api.players.publicProfile, args: { playerId: id as Id<'players'> },
  }])), [key]);
  const profiles = useQueries(requests);
  const ids = enabled ? ownerIds.flatMap(id => {
    const p = profiles[id];
    return p && !(p instanceof Error) && !p.isBlocked && !p.blockedByProfile ? (p.showcaseVehicleIds ?? []).slice(0, MAX_SHOWCASE_VEHICLES) : [];
  }) : [];
  const result = useQuery(api.vehicles.byGameIdsBatch, ids.length ? { gameIds: [...new Set(ids)] } : 'skip');
  const vehicles = (result ?? []) as unknown as Vehicle[];
  const cars = ownerIds.flatMap((ownerId, index) => {
    const p = profiles[ownerId];
    if (!enabled || Math.abs(index - nearby) > 1 || !p || p instanceof Error || p.isBlocked || p.blockedByProfile) return [];
    return (p.showcaseVehicleIds ?? []).slice(0, MAX_SHOWCASE_VEHICLES).flatMap((id: string) => {
      const vehicle = vehicles.find(v => v.id === id && v.currentOwner.id === ownerId);
      return vehicle ? [{ index, id, name: `${vehicle.brand} ${vehicle.model}`, category: vehicle.category, slug: vehicle.model3d ?? vehicleModelSlug(vehicle.brand, vehicle.model) }] : [];
    });
  });
  const urls = useVehicleModelUrls(cars.map(car => car.slug));
  return cars.map((car, i) => ({ ...car, url: urls[i] }));
}
