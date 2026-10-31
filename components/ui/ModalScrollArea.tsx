import type { PropsWithChildren } from 'react';
import { ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardSafeForm } from './keyboard-safe-layout';

/** A dialog may grow past the viewport with large text; its actions must scroll too. */
export function ModalScrollArea({ children, style, keyboard = false }: PropsWithChildren<{
  style?: StyleProp<ViewStyle>;
  keyboard?: boolean;
}>) {
  const { backgroundColor, flex: _flex, ...content } = StyleSheet.flatten(style) ?? {};
  const contentStyle = [{ flexGrow: 1, justifyContent: 'center' as const }, content];
  return <View style={[styles.fill, { backgroundColor }]}>
    {keyboard ? <KeyboardSafeForm contentPadding={false} safeAreaEdges={['top', 'bottom', 'left', 'right']} contentContainerStyle={contentStyle} showKeyboardToolbar>
      {children}
    </KeyboardSafeForm> : <SafeAreaView style={styles.fill}>
      <ScrollView style={styles.fill} contentContainerStyle={contentStyle} keyboardShouldPersistTaps="handled">
        {children}
      </ScrollView>
    </SafeAreaView>}
  </View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
