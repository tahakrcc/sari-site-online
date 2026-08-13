import { useQuery } from 'convex/react';

import { api } from '@/convex/_generated/api';
import { ClassifiedListing, classifiedSections } from '@/data/classifieds';

// Emlak / ikinci el / kiralama ilanları tamamen Convex'ten gelir (çok oyunculu).
export function useClassifiedListings(): ClassifiedListing[] {
  const listings = (useQuery(api.classifieds.listActive) ?? []) as unknown as ClassifiedListing[];
  return listings.filter(l => l.section in classifiedSections);
}

export function useClassifiedListing(id?: string): ClassifiedListing | undefined {
  const listings = useClassifiedListings();
  return id ? listings.find((item) => item.id === id) : undefined;
}
