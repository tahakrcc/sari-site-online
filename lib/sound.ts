import { clearPreloadedSource, createAudioPlayer, preload } from 'expo-audio';
import { createSoundEffects } from './soundResources';

const wheelWinSource = require('../assets/sounds/wheel-win.wav');
const successSource = require('../assets/sounds/success.wav');

// AppLifecycleProvider owns activation, settings changes and native resource cleanup.
export const sfx = createSoundEffects({
  create: kind => createAudioPlayer(kind === 'wheel' ? wheelWinSource : successSource),
  preloadWheel: () => preload(wheelWinSource),
  clearWheel: () => clearPreloadedSource(wheelWinSource),
});
