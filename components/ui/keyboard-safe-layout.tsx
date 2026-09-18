import { forwardRef, type PropsWithChildren } from 'react';
import {
  Platform,
  StyleSheet,
  View,
  type ScrollView,
  type StyleProp,
  type ViewStyle,
  useWindowDimensions,
} from 'react-native';
import {
  KeyboardAwareScrollView,
  KeyboardStickyView,
  KeyboardToolbar,
  type KeyboardAwareScrollViewProps,
  type KeyboardAwareScrollViewRef,
  type KeyboardStickyViewProps,
} from 'react-native-keyboard-controller';
import {
  SafeAreaView,
  useSafeAreaInsets,
  type Edge,
} from 'react-native-safe-area-context';

import { getKeyboardSafeLayout } from '@/lib/keyboard-safe-layout';

const DEFAULT_SAFE_AREA_EDGES: readonly Edge[] = ['left', 'right', 'bottom'];
const KEYBOARD_TOOLBAR_HEIGHT = 42;

type KeyboardSafeFormProps = Omit<
  KeyboardAwareScrollViewProps,
  'bottomOffset' | 'contentContainerStyle'
> & {
  bottomOffset?: number;
  containerStyle?: StyleProp<ViewStyle>;
  contentContainerStyle?: KeyboardAwareScrollViewProps['contentContainerStyle'];
  contentPadding?: boolean;
  safeAreaEdges?: readonly Edge[];
  showKeyboardToolbar?: boolean;
};

/**
 * Shared scroll container for entry forms. It follows the focused input using
 * the native keyboard frame and keeps Android navigation insets outside the
 * usable content area.
 */
export const KeyboardSafeForm = forwardRef<
  KeyboardAwareScrollViewRef,
  PropsWithChildren<KeyboardSafeFormProps>
>(function KeyboardSafeForm(
  {
    bottomOffset,
    children,
    containerStyle,
    contentContainerStyle,
    contentPadding = true,
    disableScrollOnKeyboardHide = true,
    keyboardDismissMode = Platform.OS === 'ios' ? 'interactive' : 'on-drag',
    keyboardShouldPersistTaps = 'handled',
    mode = 'insets',
    safeAreaEdges = DEFAULT_SAFE_AREA_EDGES,
    showKeyboardToolbar = false,
    style,
    ...props
  },
  ref,
) {
  const layout = useKeyboardSafeLayoutMetrics();

  return (
    <SafeAreaView style={[styles.fill, containerStyle]} edges={safeAreaEdges}>
      <KeyboardAwareScrollView
        ref={ref}
        bottomOffset={
          bottomOffset
          ?? layout.focusGap + (showKeyboardToolbar ? KEYBOARD_TOOLBAR_HEIGHT : 0)
        }
        contentContainerStyle={[
          styles.formContent,
          contentPadding && {
            paddingHorizontal: layout.horizontalPadding,
            paddingVertical: layout.verticalPadding,
          },
          contentContainerStyle,
        ]}
        disableScrollOnKeyboardHide={disableScrollOnKeyboardHide}
        keyboardDismissMode={keyboardDismissMode}
        keyboardShouldPersistTaps={keyboardShouldPersistTaps}
        mode={mode}
        style={[styles.fill, style]}
        {...props}
      >
        {children}
      </KeyboardAwareScrollView>
      {showKeyboardToolbar ? <KeyboardToolbar doneText="Tamam" /> : null}
    </SafeAreaView>
  );
});

type KeyboardSafeFooterProps = PropsWithChildren<{
  enabled?: boolean;
  openedGap?: number;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  testID?: string;
}> & Omit<KeyboardStickyViewProps, 'children' | 'enabled' | 'offset' | 'style'>;

/**
 * For chat composers and modal actions that must remain attached to the real
 * keyboard frame. Regular form submit buttons should stay inside
 * KeyboardSafeForm instead.
 */
export function KeyboardSafeFooter({
  children,
  contentStyle,
  enabled = true,
  openedGap,
  style,
  ...props
}: KeyboardSafeFooterProps) {
  const layout = useKeyboardSafeLayoutMetrics();
  const keyboardGap = openedGap ?? layout.focusGap;

  return (
    <KeyboardStickyView
      enabled={enabled}
      offset={{
        closed: 0,
        opened: layout.footerBottomPadding - keyboardGap,
      }}
      style={style}
      {...props}
    >
      <View
        style={[
          styles.footerContent,
          { paddingBottom: layout.footerBottomPadding },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </KeyboardStickyView>
  );
}

export function useKeyboardSafeLayoutMetrics() {
  const insets = useSafeAreaInsets();
  const { width, height, fontScale } = useWindowDimensions();

  return getKeyboardSafeLayout({
    width,
    height,
    fontScale,
    bottomInset: insets.bottom,
  });
}

export type KeyboardSafeFormRef = KeyboardAwareScrollViewRef & ScrollView;

const styles = StyleSheet.create({
  fill: { flex: 1 },
  formContent: { flexGrow: 1 },
  footerContent: { width: '100%' },
});
