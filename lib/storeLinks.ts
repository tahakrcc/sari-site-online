import config from '../app.json';

// Read the bundled config as well as configuring Expo: older native manifests
// may not yet carry these fields when the JavaScript bundle is updated.
export function storeRatingUrl(platform: string): string {
  if (platform === 'ios') return `${config.expo.ios.appStoreUrl}?action=write-review`;
  if (platform === 'android') return config.expo.android.playStoreUrl;
  return 'https://sariaraba.com.tr/';
}
