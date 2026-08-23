const ANDROID_TEST_APP_ID = 'ca-app-pub-3940256099942544~3347511713';
const IOS_TEST_APP_ID = 'ca-app-pub-3940256099942544~1458002511';

module.exports = ({ config }) => {
  const production = process.env.EAS_BUILD_PROFILE === 'production';
  const productionRequirements = [
    'EXPO_PUBLIC_ADMOB_APP_ID_ANDROID',
    'EXPO_PUBLIC_ADMOB_APP_ID_IOS',
    'EXPO_PUBLIC_ADMOB_REWARDED_ANDROID',
    'EXPO_PUBLIC_ADMOB_REWARDED_IOS',
  ];
  if (production) {
    const missing = productionRequirements.filter((name) => !process.env[name]);
    if (missing.length) throw new Error(`Production mobile config blocked; missing environment names: ${missing.join(', ')}`);
  }
  const androidAppId = process.env.EXPO_PUBLIC_ADMOB_APP_ID_ANDROID || (production ? '' : ANDROID_TEST_APP_ID);
  const iosAppId = process.env.EXPO_PUBLIC_ADMOB_APP_ID_IOS || (production ? '' : IOS_TEST_APP_ID);
  return {
    ...config,
    plugins: (config.plugins || []).map((plugin) => Array.isArray(plugin) && plugin[0] === 'react-native-google-mobile-ads'
      ? [plugin[0], { ...plugin[1], androidAppId, iosAppId }]
      : plugin),
  };
};
