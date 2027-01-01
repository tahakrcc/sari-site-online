// Her ilan aynı katalog fotoğraflarını kullanır; yalnızca kapak ve galeri sırası
// ilan bazında değişir. `sequence` art arda arttığında önce her fotoğraf bir kez
// kapak olur, sonraki turda galeri sırası da değişir.
export function listingPhotoOrder<T>(photos: readonly T[], sequence: number): T[] {
  if (photos.length < 2) return [...photos];

  const safeSequence = Math.abs(Math.trunc(Number.isFinite(sequence) ? sequence : 0));
  const coverIndex = safeSequence % photos.length;
  const cycle = Math.floor(safeSequence / photos.length);
  const cover = photos[coverIndex];
  let rest = photos.filter((_, index) => index !== coverIndex);

  if (rest.length > 1) {
    const shift = cycle % rest.length;
    rest = [...rest.slice(shift), ...rest.slice(0, shift)];
    if (Math.floor(cycle / rest.length) % 2 === 1) rest.reverse();
  }

  return [cover, ...rest];
}

export function listingPhotoSequenceFromKey(key: string): number {
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
