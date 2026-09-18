import { createAudioPlayer, preload, type AudioPlayer } from 'expo-audio';

import { useSettings } from '@/store/settings';

// Kısa başarı sesi. Oynatıcı ilk kullanımda oluşturulur (uygulama açılışını
// yavaşlatmasın). Kullanıcı ayarlardan "Ses efektleri"ni kapattıysa sessizdir;
// hata asıl akışı etkilemez.
let player: AudioPlayer | null = null;
let wheelWinPlayer: AudioPlayer | null = null;
let wheelSoundsLoaded = false;

const wheelWinSource = require('../assets/sounds/wheel-win.wav');

function getPlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(require('../assets/sounds/success.wav'));
  }
  return player;
}

function replay(audioPlayer: AudioPlayer) {
  audioPlayer.seekTo(0);
  audioPlayer.play();
}

function playIfEnabled(getAudioPlayer: () => AudioPlayer) {
  if (!useSettings.getState().sound) return;
  try {
    replay(getAudioPlayer());
  } catch {
    // Ses oynatılamadıysa oyun akışını kesme.
  }
}

function getWheelWinPlayer() {
  if (!wheelWinPlayer) wheelWinPlayer = createAudioPlayer(wheelWinSource);
  return wheelWinPlayer;
}

// Küçük çark efektlerini uygulama yüklenirken hazırla. Görsel animasyon bu
// Promise'i beklemez; hazırlık gecikirse o dönüş sessiz oynar.
const wheelSoundsReady = Promise.all([
  preload(wheelWinSource),
]).then(() => {
  getWheelWinPlayer();
  wheelSoundsLoaded = true;
}).catch(() => undefined);

export const sfx = {
  success: () => {
    playIfEnabled(getPlayer);
  },
  prepareWheel: () => wheelSoundsReady,
  wheelWin: () => {
    if (!wheelSoundsLoaded) return;
    playIfEnabled(getWheelWinPlayer);
  },
};
