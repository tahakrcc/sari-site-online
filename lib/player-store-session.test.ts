import { beforeEach, describe, expect, it } from 'vitest';

import { resetPlayerStore, usePlayerStore } from '@/store/player';

describe('oyuncu oturum storeu', () => {
  beforeEach(() => resetPlayerStore());

  it('1.001 araçlı oyuncuyu kimlik listesi taşımadan özetler', () => {
    usePlayerStore.setState({
      player: {
        ...usePlayerStore.getState().player,
        id: 'player-1001',
        ownedVehicleCount: 1_001,
      },
    });

    expect(usePlayerStore.getState().player.ownedVehicleCount).toBe(1_001);
    expect(usePlayerStore.getState().player).not.toHaveProperty('ownedVehicleIds');
  });

  it('çıkışta eski oyuncuyu temizler ve yeniden girişte stale sahiplik bırakmaz', () => {
    usePlayerStore.setState({
      player: {
        ...usePlayerStore.getState().player,
        id: 'first-player',
        displayName: 'İlk Oyuncu',
        ownedVehicleCount: 42,
      },
    });

    resetPlayerStore();
    expect(usePlayerStore.getState().player).toMatchObject({ id: '', ownedVehicleCount: 0 });

    usePlayerStore.setState({
      player: {
        ...usePlayerStore.getState().player,
        id: 'second-player',
        displayName: 'İkinci Oyuncu',
        ownedVehicleCount: 3,
      },
    });
    expect(usePlayerStore.getState().player).toMatchObject({
      id: 'second-player',
      displayName: 'İkinci Oyuncu',
      ownedVehicleCount: 3,
    });
  });
});
