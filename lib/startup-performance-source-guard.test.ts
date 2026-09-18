import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = process.cwd();

describe('oturum açılış performansı korumaları', () => {
  it('soğuk açılışta kökten araç kimliklerini sayfalayıp boşaltmaz', () => {
    const source = fs.readFileSync(path.join(root, 'components/auth/AuthGate.tsx'), 'utf8');

    expect(source).not.toContain('myVehicleIdsPaged');
    expect(source).not.toContain('usePaginatedQuery');
  });

  it('oyuncu storeuna tam kimlik listesi yerine sabit boyutlu garaj özetini yazar', () => {
    const source = fs.readFileSync(path.join(root, 'components/auth/PlayerSync.tsx'), 'utf8');

    expect(source).toContain('ownedVehicleCount: me.ownedVehicleCount');
    expect(source).not.toContain('ownedVehicleIds');
  });

  it('envanter kalan sayfaları yalnızca kullanıcı listenin sonuna geldikçe ister', () => {
    const source = fs.readFileSync(path.join(root, 'app/inventory.tsx'), 'utf8');

    expect(source).toContain('onEndReached');
    expect(source).not.toMatch(/useEffect\([\s\S]{0,400}canLoadMore[\s\S]{0,160}loadMore/);
  });

  it('kesinleşen çıkışta önceki oyuncunun store verisini temizler', () => {
    const source = fs.readFileSync(path.join(root, 'components/auth/AuthGate.tsx'), 'utf8');

    expect(source).toContain("if (mode === 'unauthenticated') resetPlayerStore()");
  });

  it('aktif ekspertiz yokken kök watcher saniyelik zamanlayıcı başlatmaz', () => {
    const source = fs.readFileSync(path.join(root, 'components/InspectionWatcher.tsx'), 'utf8');

    expect(source).toContain('if (!hasActiveTimers) return');
    expect(source).toContain('[hasActiveTimers]');
  });
});
