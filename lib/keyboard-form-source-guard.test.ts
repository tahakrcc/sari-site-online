import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const KEYBOARD_SAFE_LONG_FORMS = [
  'app/(tabs)/create.tsx',
  'app/listing/edit/[id].tsx',
  'app/profile/edit.tsx',
  'app/gallery/manage.tsx',
  'app/gallery/sell.tsx',
  'app/gallery/dashboard.tsx',
  'app/price-alert/[id].tsx',
];

describe('uzun form klavye korumaları', () => {
  it.each(KEYBOARD_SAFE_LONG_FORMS)('%s ortak klavye formunu kullanır', (path) => {
    const source = readFileSync(path, 'utf8');

    expect(source).toContain('KeyboardSafeForm');
    expect(source).not.toContain('KeyboardAvoidingView');
  });

  it('alım talebinde eğitim hedefleri ve sabit yayın düğmesi klavyeyle birlikte çalışır', () => {
    const source = readFileSync('app/buy-request/new.tsx', 'utf8');

    expect(source).toContain('GuideKeyboardSafeForm');
    expect(source).toContain('KeyboardSafeFooter');
  });

  it('vitrin araç listesini sarmadan klavye kapanma davranışını tanımlar', () => {
    const source = readFileSync('app/profile/showcase.tsx', 'utf8');

    expect(source).toContain('keyboardDismissMode="on-drag"');
    expect(source).toContain('keyboardShouldPersistTaps="handled"');
  });
});
