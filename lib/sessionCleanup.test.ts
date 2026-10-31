import { afterEach, expect, test } from 'vitest';
import { resetPlayerStore, syncPlayerStore, usePlayerStore } from '@/store/player';
import { useListingSession } from '@/store/listings';
import { isCurrentInspection, useInspectionTimers } from '@/store/inspection';
import { useTutorialForm } from '@/store/tutorial';

afterEach(() => resetPlayerStore());

test('confirmed logout clears account-specific timers, draft and feed state', () => {
  useInspectionTimers.getState().start('old-listing', 'old-request');
  useTutorialForm.setState({ vehicleId: 'old-car', photos: 4 });
  useListingSession.setState({ query: 'old-search', scrollOffset: 600, anchorListingId: 'old-listing', initialNumItems: 120 });
  resetPlayerStore();
  expect(useInspectionTimers.getState().active).toEqual({});
  expect(useTutorialForm.getState()).toEqual({ vehicleId: '', photos: 0 });
  expect(useListingSession.getState()).toMatchObject({ query: '', scrollOffset: 0, anchorListingId: undefined, initialNumItems: 12 });
  expect(usePlayerStore.getState().player.id).toBe('');
  useInspectionTimers.getState().start('new-listing');
  expect(Object.keys(useInspectionTimers.getState().active)).toEqual(['new-listing']);
});

test('profile refresh preserves timers but a different account clears them', () => {
  const first = { ...usePlayerStore.getState().player, id: 'first' };
  syncPlayerStore(first);
  useInspectionTimers.getState().start('first-car');
  syncPlayerStore({ ...first, balance: 200 });
  expect(useInspectionTimers.getState().active['first-car']).toBeDefined();
  syncPlayerStore({ ...first, id: 'second' });
  expect(useInspectionTimers.getState().active).toEqual({});
  expect(usePlayerStore.getState().player.id).toBe('second');
});

test('late completion from the previous account cannot consume a replacement timer', async () => {
  useInspectionTimers.getState().start('same-listing', 'first-request');
  const oldTimer = useInspectionTimers.getState().active['same-listing'];
  let finish!: () => void;
  const request = new Promise<void>(resolve => { finish = resolve; });
  let navigated = false;
  const completion = request.then(() => {
    if (!isCurrentInspection('same-listing', oldTimer)) return;
    useInspectionTimers.getState().clear('same-listing');
    navigated = true;
  });
  resetPlayerStore();
  useInspectionTimers.getState().start('same-listing', 'second-request');
  finish();
  await completion;
  expect(navigated).toBe(false);
  expect(useInspectionTimers.getState().active['same-listing'].requestId).toBe('second-request');
});
