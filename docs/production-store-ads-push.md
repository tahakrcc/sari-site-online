# Production store, ads, and push gate

The backend fails closed when provider configuration is missing. Do not place private keys in the Expo bundle.

## Apple

- Convex env: `APPLE_IAP_ISSUER_ID`, `APPLE_IAP_KEY_ID`, `APPLE_IAP_PRIVATE_KEY`, and numeric `APPLE_APP_ID`.
- Configure App Store Server Notifications V2 to `https://<convex-site>/store/apple/notifications/v2`.
- The verifier uses Apple's official Node server library and the DER trust anchors downloaded from:
  - `https://www.apple.com/certificateauthority/AppleRootCA-G2.cer`
  - `https://www.apple.com/certificateauthority/AppleRootCA-G3.cer`
- Create all four consumable products in App Store Connect and complete sandbox purchase/replay/refund tests before setting `APPLE_FOUR_PRODUCTS_SANDBOX_VERIFIED=1` and `APPLE_NOTIFICATIONS_V2_VERIFIED=1` in the release job.

## Google Play

- Convex env: `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`.
- The backend grants only `PURCHASED` products bound to the player's obfuscated account ID and then consumes them server-side.
- A bounded, paginated voided-purchase reconciliation job runs every six hours. Production Android builds intentionally remain blocked until it is exercised against the real Play project and its refund result is verified; do not set `GOOGLE_PLAY_REFUND_RECONCILIATION_VERIFIED=1` early.

## AdMob

- Expo build env: `EXPO_PUBLIC_ADMOB_APP_ID_ANDROID`, `EXPO_PUBLIC_ADMOB_APP_ID_IOS`, `EXPO_PUBLIC_ADMOB_REWARDED_ANDROID`, `EXPO_PUBLIC_ADMOB_REWARDED_IOS`.
- Convex env: `ADMOB_SSV_AD_UNIT_ID`, `ADMOB_SSV_REWARD_ITEM`, `ADMOB_SSV_REWARD_AMOUNT`.
- Configure the rewarded unit's SSV callback as `https://<convex-site>/admob/reward`, verify it end-to-end, then set `ADMOB_SSV_CALLBACK_CONFIRMED=1` only in the release job.
- Google sample IDs are used only in development. Production config has no fallback ID.

## Expo push

- `EXPO_ACCESS_TOKEN` is optional for projects without Expo push access-token security and required when that security setting is enabled.
- Tickets and receipts are persisted. Receipt checks run after about 15 minutes; `DeviceNotRegistered` removes the exact token from the owning player.
