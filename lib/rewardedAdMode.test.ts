import { expect, it } from 'vitest';
import { usesSampleRewardedAd } from './rewardedAdMode';
it.each(['http://127.0.0.1:3210', 'http://localhost:3210', 'http://10.0.2.2:3210', 'http://192.168.1.12:3210', 'http://[::1]:3210'])('does not reserve real rewards against unreachable local SSV: %s', url => {
  expect(usesSampleRewardedAd(true, '1', url)).toBe(true);
});
it('allows explicit SSV testing only against a reachable deployment and never changes release rewards', () => {
  expect(usesSampleRewardedAd(true, '1', 'https://dev.convex.cloud')).toBe(false);
  expect(usesSampleRewardedAd(true, undefined, 'https://dev.convex.cloud')).toBe(true);
  expect(usesSampleRewardedAd(false, undefined, 'https://prod.convex.cloud')).toBe(false);
});
it('enables local reward simulation only in a local development app', async () => {
  const { allowsLocalTestReward } = await import('./rewardedAdMode');
  expect(allowsLocalTestReward(true, 'http://127.0.0.1:3210')).toBe(true);
  expect(allowsLocalTestReward(true, 'http://10.0.2.2:3210')).toBe(true);
  expect(allowsLocalTestReward(false, 'http://127.0.0.1:3210')).toBe(false);
  expect(allowsLocalTestReward(true, 'https://prod.convex.cloud')).toBe(false);
});
