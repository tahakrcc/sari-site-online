// One short-lived, display-only preview. Never used for price or purchase decisions.
type Preview = { id: string; title: string; photoUrls?: string[]; model3d?: string; price: number };
let selected: { accountId: string; at: number; listing: Preview } | undefined;
export function rememberListingPreview(accountId: string, listing: Preview) {
  selected = { accountId, at: Date.now(), listing: { ...listing, photoUrls: listing.photoUrls?.slice(0, 1) } };
}
export function getListingPreview(accountId: string, id: string) {
  return selected?.accountId === accountId && selected.listing.id === id && Date.now() - selected.at < 60_000
    ? selected.listing : undefined;
}
