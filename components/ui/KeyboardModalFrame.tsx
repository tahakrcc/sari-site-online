import type { PropsWithChildren } from 'react';
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { SafeAreaView } from 'react-native-safe-area-context';

/** For searchable pickers: preserve their virtualized/scrolling list. */
export function KeyboardModalFrame({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const { backgroundColor, ...contentStyle } = StyleSheet.flatten(style) ?? {};
  return <View style={[styles.fill, { backgroundColor }]}>
    <KeyboardAvoidingView style={styles.fill} behavior="padding" automaticOffset>
      <SafeAreaView style={styles.fill}>
        <View style={[styles.fill, contentStyle]}>{children}</View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </View>;
}

const styles = StyleSheet.create({ fill: { flex: 1 } });
