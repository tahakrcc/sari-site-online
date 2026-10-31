import { Modal as NativeModal, Platform, type ModalProps } from 'react-native';
import { StatusBar, type StatusBarStyle } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';

/** Native dialogs have their own window; measure its insets, not the screen beneath. */
type AppModalProps = Omit<ModalProps, 'onRequestClose'> & {
  onRequestClose: NonNullable<ModalProps['onRequestClose']>;
  systemBarStyle?: StatusBarStyle;
};

export function AppModal({ children, systemBarStyle, ...props }: AppModalProps) {
  return <NativeModal statusBarTranslucent navigationBarTranslucent {...props}>
    <SafeAreaProvider>
      {Platform.OS === 'android' ? <StatusBar hidden={false} style={systemBarStyle ?? (props.transparent ? 'light' : 'dark')} /> : null}
      {children}
    </SafeAreaProvider>
  </NativeModal>;
}
