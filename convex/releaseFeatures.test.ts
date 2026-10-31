/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { expect, test } from 'vitest';
import { api } from './_generated/api';
import { modules } from './test.setup';
import schema from './schema';

test('yeni özellikler varsayılan olarak kapalıdır ve oyuncu açamaz', async () => {
  const t = convexTest(schema, modules);
  expect(await t.query(api.releaseFeatures.publicState, {})).toEqual({ brokerage: false, battlePass: false, tkEvent: false });
  await expect(t.mutation(api.releaseFeatures.setEnabled, { feature: 'brokerage', enabled: true })).rejects.toThrow();
  expect(await t.query(api.releaseFeatures.publicState, {})).toEqual({ brokerage: false, battlePass: false, tkEvent: false });
});
