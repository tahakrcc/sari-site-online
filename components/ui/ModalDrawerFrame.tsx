import type { PropsWithChildren } from 'react';
import { View, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

/** Mounted inside AppModal so every drawer uses its own window's safe area. */
export function ModalDrawerFrame({ children, style, keyboard = false }: PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}>) {
  const content = <SafeAreaView style={styles.fill} edges={['top', 'bottom', 'left', 'right']}>
    {children}
  </SafeAreaView>;
  return keyboard
    ? <KeyboardAvoidingView style={style} behavior="padding" automaticOffset>{content}</KeyboardAvoidingView>
    : <View style={style}>{content}</View>;
}
const styles = StyleSheet.create({ fill: { flex: 1 } });
