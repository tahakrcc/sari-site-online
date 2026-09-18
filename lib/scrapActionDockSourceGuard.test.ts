import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

describe('scrap action dock source guard', () => {
  const source = fs.readFileSync(path.join(process.cwd(), 'app/vehicle/scrap/[id].tsx'), 'utf8');

  it('keeps the sale actions in a safe-area aware fixed dock', () => {
    expect(source).toContain('useSafeAreaInsets');
    expect(source).toContain('contentInsetAdjustmentBehavior="automatic"');
    expect(source).toContain('styles.actionDock');
    expect(source).toContain("position: 'absolute'");
  });

  it('requires an explicit irreversible-sale confirmation', () => {
    expect(source).toContain('Hurda satışını onayla');
    expect(source).toContain('Satışı Onayla');
    expect(source).toContain('Bu işlem geri alınamaz');
  });
});
