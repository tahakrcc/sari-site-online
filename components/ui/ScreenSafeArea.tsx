import { Platform, StyleSheet, View, type ViewProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';

/** Stack screens without a keyboard/form/footer inset owner. The root owns top. */
export function ScreenSafeArea({ keyboardAvoiding = false, ...props }: ViewProps & { keyboardAvoiding?: boolean }) {
  if (Platform.OS !== 'android' && Platform.OS !== 'ios') return <View {...props} />;
  const backgroundColor = StyleSheet.flatten(props.style)?.backgroundColor;
  // An inner viewport also constrains absolutely positioned bottom actions.
  const viewport = <SafeAreaView style={{ flex: 1, backgroundColor }} edges={['left', 'right', 'bottom']}>
    <View {...props} />
  </SafeAreaView>;
  return keyboardAvoiding
    ? <KeyboardAvoidingView style={{ flex: 1, backgroundColor }} behavior="padding" automaticOffset>{viewport}</KeyboardAvoidingView>
    : viewport;
}
