type Player = { seekTo: (seconds: number) => void | Promise<void>; play: () => void; remove: () => void };
type Dependencies = {
  create: (kind: 'success' | 'wheel') => Player;
  preloadWheel: () => Promise<void>;
  clearWheel: () => Promise<void>;
};

/** Own native resources explicitly; serialize preload/clear across background races. */
export function createSoundEffects(deps: Dependencies) {
  let active = false;
  let generation = 0;
  let success: Player | undefined;
  let wheel: Player | undefined;
  let preparing: Promise<void> | undefined;
  let cleanup = Promise.resolve();

  const prepareWheel = (): Promise<void> => {
    if (!active || wheel) return Promise.resolve();
    if (preparing) return preparing;
    const epoch = generation;
    const previousCleanup = cleanup;
    const task = previousCleanup.then(async () => {
      if (!active || generation !== epoch) return;
      await deps.preloadWheel();
      if (active && generation === epoch) wheel = deps.create('wheel');
    }).catch(() => {}).finally(() => { if (preparing === task) preparing = undefined; });
    preparing = task;
    return task;
  };

  const release = () => {
    active = false;
    generation++;
    for (const player of [success, wheel]) {
      try { player?.remove(); } catch { /* Optional audio must not interrupt navigation. */ }
    }
    success = wheel = undefined;
    const pending = preparing;
    preparing = undefined;
    cleanup = Promise.all([cleanup, pending]).then(() => deps.clearWheel()).catch(() => {});
    return cleanup;
  };

  const replay = (player: Player) => {
    const epoch = generation;
    try {
      void Promise.resolve(player.seekTo(0)).then(() => {
        if (active && generation === epoch) player.play();
      }).catch(() => {});
    } catch { /* Optional audio. */ }
  };
  return {
    prepareWheel,
    release,
    setActive(value: boolean) {
      if (value === active) return;
      if (!value) { void release(); return; }
      active = true;
      void prepareWheel();
    },
    success() {
      if (!active) return;
      try { success ??= deps.create('success'); replay(success); } catch { /* Optional audio. */ }
    },
    wheelWin() { if (active && wheel) replay(wheel); },
  };
}
