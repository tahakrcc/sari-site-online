import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path: string) => readFileSync(path, 'utf8');

describe('teklif, takas ve açılır pencere klavye korumaları', () => {
  it.each(['app/offer/[id].tsx', 'app/trade/[id].tsx'])(
    '%s ortak klavye formunu ve sayı klavyesi kapatma yolunu kullanır',
    (path) => {
      const source = read(path);

      expect(source).toContain('KeyboardSafeForm');
      expect(source).toContain('showKeyboardToolbar');
      expect(source).toContain('returnKeyType="done"');
    },
  );

  it.each(['components/ui/AmountDialog.tsx', 'components/ui/ReportDialog.tsx'])(
    '%s kısa ekranda kayabilir ve tüm güvenli alanları korur',
    (path) => {
      const source = read(path);

      expect(source).toContain('KeyboardSafeForm');
      expect(source).toContain("safeAreaEdges={['top', 'left', 'right', 'bottom']}");
      expect(source).toContain('showKeyboardToolbar');
    },
  );

  it('sohbet teklif paneli sistem klavye hareketini izler', () => {
    const source = read('app/conversation/[id].tsx');

    expect(source).toContain("from 'react-native-keyboard-controller'");
    expect(source).toContain('automaticOffset');
    expect(source).toContain('keyboardToolbar');
  });

  it('konum seçici ve araç seçici klavyeyle liste dokunuşlarını korur', () => {
    const location = read('components/ui/LocationPicker.tsx');
    const vehicle = read('components/vehicle/GalleryVehiclePickerModal.tsx');

    expect(location).toContain('KeyboardModalFrame');
    expect(location).toContain('keyboardShouldPersistTaps="handled"');
    expect(vehicle).toContain('keyboardDismissMode="on-drag"');
    expect(vehicle).toContain('keyboardShouldPersistTaps="handled"');
    expect(vehicle).toContain('<ScreenSafeArea');
    expect(vehicle).toContain('automaticOffset');
  });
});
