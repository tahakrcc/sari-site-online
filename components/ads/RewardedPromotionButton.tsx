import { Pressable, StyleSheet } from 'react-native';
import { LocalizedText as Text } from '@/components/ui/LocalizedText';
import { ReactNode } from 'react';

type Props = { listingGameId?: string; disabled?: boolean; onMessage: (message: string, success?: boolean) => void; style?: any; children?: ReactNode | ((busy: boolean) => ReactNode) };

export function RewardedPromotionButton({ style, children }: Props) {
  return <Pressable disabled style={style || styles.button}>{typeof children === 'function' ? children(false) : children || <Text style={styles.text}>Reklam yalnızca iOS ve Android uygulamasında izlenebilir</Text>}</Pressable>;
}

const styles = StyleSheet.create({ button: { minHeight: 52, padding: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: '#AEB9BE' }, text: { color: '#FFF', fontSize: 10, fontWeight: '900', textAlign: 'center' } });
