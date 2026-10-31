export function assertGalleryDealNotExpired(outcome: 'expired' | null): void {
  if (outcome === 'expired') {
    throw new Error('Teklifin süresi doldu. Araç serbest bırakıldı ve ücret kesilmedi.');
  }
}
