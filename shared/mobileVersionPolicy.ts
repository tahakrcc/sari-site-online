// Compare store-facing native versions; OTA manifest versions may differ.
export function compareNativeVersions(left: string, right: string): number | null {
  const parse = (value: string) => /^\d+\.\d+\.\d+$/.test(value)
    ? value.split('.').map(Number)
    : null;
  const a = parse(left);
  const b = parse(right);
  if (!a || !b || [...a, ...b].some(part => !Number.isSafeInteger(part))) return null;
  for (let index = 0; index < 3; index += 1) {
    if (a[index] !== b[index]) return a[index] < b[index] ? -1 : 1;
  }
  return 0;
}

export function needsStoreUpdate(installed: string | null | undefined, minimum: string): boolean {
  if (!installed) return false;
  return compareNativeVersions(installed, minimum) === -1;
}
