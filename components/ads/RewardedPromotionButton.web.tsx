import { Pressable, StyleSheet } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';

export function RewardedPromotionButton() {
  return <Pressable disabled style={styles.button}><Text style={styles.text}>Reklam yalnızca iOS ve Android uygulamasında izlenebilir</Text></Pressable>;
}

const styles = StyleSheet.create({ button: { minHeight: 52, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#AEB9BE' }, text: { color: '#FFF', fontSize: 10, fontWeight: '900', textAlign: 'center' } });
