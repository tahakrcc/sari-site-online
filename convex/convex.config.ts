import { defineApp } from 'convex/server';
import { v } from 'convex/values';
import aggregate from '@convex-dev/aggregate/convex.config';
import shardedCounter from '@convex-dev/sharded-counter/convex.config';
import presence from '@convex-dev/presence/convex.config.js';

const app = defineApp({
  env: {
    ADMIN_ACCESS_CODE_SECRET: v.optional(v.string()),
    ADMIN_LOGIN_CONTEXT_SECRET: v.optional(v.string()),
    SIGNUP_PROOF_SECRET: v.optional(v.string()),
    LOCAL_SIGNUP_WITHOUT_PROOF: v.optional(v.string()),
    ADMIN_PORTAL_USERNAME: v.optional(v.string()),
    ADMIN_PORTAL_PASSWORD_HASH: v.optional(v.string()),
    APPLE_IAP_ISSUER_ID: v.optional(v.string()),
    APPLE_IAP_KEY_ID: v.optional(v.string()),
    APPLE_IAP_PRIVATE_KEY: v.optional(v.string()),
    APPLE_APP_ID: v.optional(v.string()),
    GOOGLE_PLAY_SERVICE_ACCOUNT_JSON: v.optional(v.string()),
    ADMOB_SSV_AD_UNIT_ID: v.optional(v.string()),
    ADMOB_SSV_AD_UNIT_ID_IOS: v.optional(v.string()),
    ADMOB_SSV_REWARD_ITEM: v.optional(v.string()),
    ADMOB_SSV_REWARD_AMOUNT: v.optional(v.string()),
    EXPO_ACCESS_TOKEN: v.optional(v.string()),
  },
});
app.use(presence);
app.use(aggregate, { name: 'galleryHistory' });
app.use(shardedCounter, { name: 'metricCounters' });
export default app;
