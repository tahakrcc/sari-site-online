import { LocalizedAlert as Alert } from './localizedAlert';

// Takip etme onaysız yapılır; TAKİPTEN ÇIKMA için "emin misin?" onayı ister.
// Hem oyuncu hem galeri takibinde kullanılır.
export function confirmFollowToggle(isFollowing: boolean, name: string, run: () => void) {
  if (!isFollowing) {
    run();
    return;
  }
  Alert.alert(
    'Takibi bırak',
    `${name || 'Bu hesap'} takibinden çıkmak istediğine emin misin?`,
    [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Takibi Bırak', style: 'destructive', onPress: run },
    ],
  );
}
