import { createAudioPlayer, type AudioPlayer } from 'expo-audio';

import { useSettings } from '@/store/settings';

// Kısa başarı sesi. Oynatıcı ilk kullanımda oluşturulur (uygulama açılışını
// yavaşlatmasın). Kullanıcı ayarlardan "Ses efektleri"ni kapattıysa sessizdir;
// hata asıl akışı etkilemez.
let player: AudioPlayer | null = null;

function getPlayer(): AudioPlayer {
  if (!player) {
    player = createAudioPlayer(require('../assets/sounds/success.wav'));
  }
  return player;
}

export const sfx = {
  success: () => {
    if (!useSettings.getState().sound) return;
    try {
      const p = getPlayer();
      p.seekTo(0);
      p.play();
    } catch {
      // ses oynatılamadıysa yut (kritik değil)
    }
  },
};
