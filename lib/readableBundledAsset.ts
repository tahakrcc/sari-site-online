import { Asset } from 'expo-asset';

/** Return an actual file URI for bundled data that will be read as bytes. */
export async function readableBundledAssetUri(asset: Asset): Promise<string> {
  // Android drawable assets expose a resource name as localUri. That works for
  // <Image>, but File and the WebView model bridge need a readable file:// URI.
  if (asset.localUri && !/^[a-z][a-z\d+.-]*:/i.test(asset.localUri)) {
    const copy = Asset.fromURI(asset.uri);
    await copy.downloadAsync();
    if (!copy.localUri?.startsWith('file://')) throw new Error('Bundled gallery resource unavailable');
    return copy.localUri;
  }
  if (!asset.localUri) await asset.downloadAsync();
  if (!asset.localUri) throw new Error('Bundled gallery resource unavailable');
  return asset.localUri;
}
