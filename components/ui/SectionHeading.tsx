import {
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from "react-native";
import { LocalizedText as Text } from "@/components/ui/LocalizedText";

import { colors, spacing, typography } from "@/constants/theme";
import { AppIcon } from "./AppIcon";

type Props = {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  style?: StyleProp<ViewStyle>;
};

export function SectionHeading({
  title,
  subtitle,
  actionLabel,
  onAction,
  style,
}: Props) {
  return (
    <View style={[styles.container, style]}>
      <View style={styles.copy}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {actionLabel && onAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={actionLabel}
          hitSlop={8}
          onPress={onAction}
          style={({ pressed }) => [styles.action, pressed && styles.pressed]}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
          <AppIcon name="right" size={13} color={colors.brandBlue} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.md,
  },
  copy: { flex: 1 },
  title: {
    color: colors.ink,
    fontSize: typography.section,
    fontWeight: "800",
    letterSpacing: -0.2,
  },
  subtitle: {
    color: colors.muted,
    fontSize: typography.caption,
    lineHeight: 16,
    marginTop: 2,
  },
  action: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingLeft: spacing.md,
  },
  actionText: {
    color: colors.brandBlue,
    fontSize: typography.caption,
    fontWeight: "800",
  },
  pressed: { opacity: 0.65 },
});
