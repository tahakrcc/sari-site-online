import {
  ActivityIndicator,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import {
  colors,
  controlSize,
  radius,
  spacing,
  typography,
} from "@/constants/theme";
import { AppIcon, AppIconName } from "./AppIcon";

type Props = {
  label: string;
  onPress: () => void;
  tone?: "primary" | "secondary" | "danger" | "ghost";
  icon?: AppIconName;
  compact?: boolean;
  disabled?: boolean;
  busy?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
};

export function ActionButton({
  label,
  onPress,
  tone = "primary",
  icon,
  compact = false,
  disabled = false,
  busy = false,
  accessibilityLabel,
  style,
}: Props) {
  const foreground =
    tone === "primary"
      ? colors.surface
      : tone === "danger"
        ? colors.danger
        : colors.brandBlue;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: disabled || busy, busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        styles.base,
        compact && styles.compact,
        styles[tone],
        (disabled || busy) && styles.disabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={foreground} />
      ) : (
        <View style={styles.content}>
          {icon ? (
            <AppIcon name={icon} size={compact ? 15 : 17} color={foreground} />
          ) : null}
          <Text
            style={[
              styles.text,
              tone !== "primary" && styles.secondaryText,
              tone === "danger" && styles.dangerText,
            ]}
          >
            {label}
          </Text>
        </View>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: controlSize.button,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: spacing.xl,
    borderRadius: radius.md,
  },
  compact: { minHeight: controlSize.touch, paddingHorizontal: spacing.lg },
  content: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
  },
  primary: { backgroundColor: colors.brandBlue },
  secondary: {
    borderWidth: 1,
    borderColor: colors.brandBlue,
    backgroundColor: colors.surface,
  },
  danger: {
    borderWidth: 1,
    borderColor: colors.danger,
    backgroundColor: "#FFF7F7",
  },
  ghost: { backgroundColor: "transparent" },
  text: { color: colors.surface, fontSize: typography.meta, fontWeight: "800" },
  secondaryText: { color: colors.brandBlue },
  dangerText: { color: colors.danger },
  disabled: { opacity: 0.45 },
  pressed: { opacity: 0.72 },
});
