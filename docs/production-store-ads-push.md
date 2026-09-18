# Production store, ads, and push gate

The backend fails closed when provider configuration is missing. Do not place private keys in the Expo bundle.

## Verified status — 2026-09-05

- Production deployment: `shocking-rabbit-956`.
- Google Play Console shows `com.sariaraba.app` as draft. Internal test setup is 2/3 complete; release preview/confirmation is outstanding. Closed testing shows 0 enrolled testers and requires 12 testers for 14 days before production access. EAS currently has no Android build, so an Android App Bundle must still be produced and uploaded.
- Google Play's Payment profile page explicitly requires creating a payment profile. The account owner must complete this financial-account setup before monetization can proceed.
- App Store Connect app ID `6804392168`, iOS 1.0.2 is Prepare for Submission. Build 16 is selected, Turkish metadata is filled, three 6.5-inch screenshots are uploaded, and the review account/contact fields are filled. Build 16 was produced on 2026-08-24 and does not contain the 2026-09-05 economy, league, purchase recovery, or native 3D system-photo changes; a fresh build must replace it before review.
- All four matching consumables exist and are attached to the draft submission. Verified current prices: 19.90 / 39.90 / 99.90 / 199.90 TRY and 0.99 / 1.99 / 4.99 / 9.99 USD. The 900k description includes two 3-hour promotions.
- Production Convex now has the Apple purchase verifier variables and the 2026-09-05 backend deployment. End-to-end sandbox purchase/replay/refund and App Store Server Notifications V2 still need verification. Do not interpret passing unit tests as store readiness.
- Local purchase recovery now checks unfinished iOS transactions explicitly, retries on foreground/network recovery, and offers a manual retry. Failed verification/finalization remains eligible for retry; server transaction deduplication prevents duplicate credit. These client changes require a new distributed build to reach store users.

Required consumable catalog (Apple prices verified in App Store Connect; Google prices remain unverified):

| Product ID | Coins | TRY | USD | Extra |
| --- | ---: | ---: | ---: | --- |
| `com.sariaraba.app.coins75k` | 75,000 | 19.90 | 0.99 | — |
| `com.sariaraba.app.coins160k` | 160,000 | 39.90 | 1.99 | — |
| `com.sariaraba.app.coins425k` | 425,000 | 99.90 | 4.99 | — |
| `com.sariaraba.app.coins900k` | 900,000 | 199.90 | 9.99 | Two 3-hour promotions |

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
- SSV `ad_unit` is the numeric ad-unit suffix, not the SDK's full `ca-app-pub-…/…` ID. Set `ADMOB_SSV_AD_UNIT_ID=4462016381` (Android) and `ADMOB_SSV_AD_UNIT_ID_IOS=5496886131` (iOS); keep the full IDs in Expo's rewarded-unit variables.
- To exercise SSV on an iOS simulator, set `EXPO_PUBLIC_ADMOB_SSV_TEST=1` in the local development environment. This uses our own rewarded unit on the simulator's automatic test-device mode and can grant a real promotion in the connected database. Physical devices must be registered as AdMob test devices first. Without this flag, development uses Google's sample unit and grants no promotion.
- Configure the rewarded unit's SSV callback as `https://<convex-site>/admob/reward`, verify it end-to-end, then set `ADMOB_SSV_CALLBACK_CONFIRMED=1` only in the release job.
- Google sample IDs are used only in development. Production config has no fallback ID.

## Expo push

- `EXPO_ACCESS_TOKEN` is optional for projects without Expo push access-token security and required when that security setting is enabled.
- Tickets and receipts are persisted. Receipt checks run after about 15 minutes; `DeviceNotRegistered` removes the exact token from the owning player.
